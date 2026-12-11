import base64
from datetime import datetime, timezone
import hashlib
import hmac
import json
import re
import secrets
from typing import Any, Dict, List, Optional
import urllib.error
from urllib.parse import quote
import urllib.request

from bson import ObjectId
from fastapi import APIRouter, Body, Depends, Header, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import get_current_user, require_roles
from app.config import get_settings
from app.database import get_db
from app.memberships import count_org_members
from app.models import (
    CreateOrderRequest,
    CreateOrderResponse,
    DowngradeRequest,
    DowngradeResponse,
    InvoiceResponse,
    PLAN_CONFIG,
    PLAN_ORDER,
    UpgradeRequest,
    UpgradeResponse,
    VerifyPaymentRequest,
)
from app.serializers import serialize_invoice, serialize_organization

router = APIRouter(prefix="/api/billing", tags=["Billing"])


def _build_invoice_description(target_plan: str, plan_cfg: Dict[str, Any]) -> str:
    seats_label = (
        "Unlimited Seats"
        if plan_cfg["memberLimit"] == -1
        else f"{plan_cfg['memberLimit']} Seats"
    )
    tasks_label = (
        "Unlimited Tasks"
        if plan_cfg["taskLimit"] == -1
        else f"{plan_cfg['taskLimit']} Tasks"
    )
    vault_label = (
        "Unlimited Vault Notes"
        if plan_cfg["vaultLimit"] == -1
        else f"{plan_cfg['vaultLimit']} Vault Notes"
    )
    return (
        f"PayPulse {target_plan} Plan — Monthly Subscription "
        f"({seats_label}, {tasks_label}, {vault_label})"
    )


async def _apply_plan_upgrade(
    db: AsyncIOMotorDatabase,
    *,
    org_id: str,
    current_plan: str,
    target_plan: str,
    actor_name: str,
    actor_role: str,
    idempotency_key: Optional[str] = None,
    order_id: Optional[str] = None,
    payment_id: Optional[str] = None,
    utr_number: Optional[str] = None,
    payment_method: Optional[str] = None,
    payment_details: Optional[str] = None,
    gateway_mode: Optional[str] = None,
) -> UpgradeResponse:
    plan_cfg = PLAN_CONFIG[target_plan]
    await db.organizations.update_one(
        {"_id": ObjectId(org_id)},
        {
            "$set": {
                "plan": target_plan,
                "memberLimit": plan_cfg["memberLimit"],
                "taskLimit": plan_cfg["taskLimit"],
                "vaultLimit": plan_cfg["vaultLimit"],
            }
        },
    )

    updated_org = await db.organizations.find_one({"_id": ObjectId(org_id)})
    now = datetime.now(timezone.utc)
    invoice_number = f"PP-{now.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"

    invoice_doc = {
        "organizationId": org_id,
        "invoiceNumber": invoice_number,
        "planName": target_plan,
        "amount": plan_cfg["price"],
        "subtotal": plan_cfg["subtotal"],
        "taxRate": plan_cfg["taxRate"],
        "taxAmount": plan_cfg["taxAmount"],
        "status": "PAID",
        "companyName": updated_org["companyName"],
        "description": _build_invoice_description(target_plan, plan_cfg),
        "idempotencyKey": idempotency_key,
        "orderId": order_id,
        "paymentId": payment_id,
        **({"utrNumber": utr_number} if utr_number else {}),
        "paymentMethod": payment_method,
        "paymentDetails": payment_details,
        "gatewayMode": gateway_mode,
        "createdAt": now,
    }
    inv_result = await db.invoices.insert_one(invoice_doc)
    invoice_doc["_id"] = inv_result.inserted_id

    if payment_id or utr_number:
        method_label = payment_method or "Online Payment"
        if payment_details:
            method_label = f"{method_label} ({payment_details})"
        ref_parts = []
        if utr_number:
            ref_parts.append(f"UTR {utr_number}")
        if payment_id:
            ref_parts.append(f"Txn {payment_id}")
        await log_audit_event(
            db,
            organization_id=org_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action="PAYMENT_CAPTURED",
            details=(
                f"Captured ₹{plan_cfg['price']}.00 via {method_label} · "
                f"{', '.join(ref_parts)} (Order {order_id})"
            ),
        )

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=actor_name,
        actor_role=actor_role,
        action="PLAN_UPGRADED",
        details=(
            f"Upgraded workspace from {current_plan} to {target_plan} "
            f"(₹{plan_cfg['price']}.00 incl. 18% GST). Invoice {invoice_number} PAID"
        ),
    )

    return UpgradeResponse(
        message=f"Successfully upgraded workspace to PayPulse {target_plan}",
        organization=serialize_organization(updated_org),
        invoice=serialize_invoice(invoice_doc),
    )


def _create_razorpay_order_sync(
    *, key_id: str, key_secret: str, amount_paise: int, receipt: str, notes: Dict[str, Any]
) -> str:
    try:
        import razorpay  # type: ignore

        client = razorpay.Client(auth=(key_id, key_secret))
        res = client.order.create(
            {
                "amount": amount_paise,
                "currency": "INR",
                "receipt": receipt,
                "notes": notes,
            }
        )
        return res["id"]
    except ImportError:
        auth_b64 = base64.b64encode(f"{key_id}:{key_secret}".encode()).decode()
        body = json.dumps(
            {
                "amount": amount_paise,
                "currency": "INR",
                "receipt": receipt,
                "notes": notes,
            }
        ).encode()
        req = urllib.request.Request(
            "https://api.razorpay.com/v1/orders",
            data=body,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Basic {auth_b64}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode())
            return data["id"]


@router.post("/create-order", response_model=CreateOrderResponse)
async def create_payment_order(
    payload: CreateOrderRequest,
    idempotency_key_header: Optional[str] = Header(
        default=None, alias="Idempotency-Key"
    ),
    current_user: Dict[str, Any] = Depends(require_roles("Owner")),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]
    current_plan = org_doc.get("plan", "FREE")
    target_plan = payload.plan

    if PLAN_ORDER.get(target_plan, 0) <= PLAN_ORDER.get(current_plan, 0):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_UPGRADE",
                "message": f"Workspace is already on the {current_plan} plan.",
            },
        )

    idempotency_key = (
        idempotency_key_header or payload.idempotencyKey or None
    )

    if idempotency_key:
        existing_order = await db.payment_orders.find_one(
            {
                "organizationId": org_id,
                "idempotencyKey": idempotency_key,
                "planName": target_plan,
                "status": "CREATED",
            }
        )
        if existing_order:
            return CreateOrderResponse(
                orderId=existing_order["orderId"],
                amountPaise=existing_order["amountPaise"],
                currency="INR",
                planName=existing_order["planName"],
                subtotal=existing_order["subtotal"],
                gstAmount=existing_order["gstAmount"],
                totalAmount=existing_order["totalAmount"],
                gatewayMode=existing_order["gatewayMode"],
                upiUri=existing_order.get("upiUri"),
                merchantUpiId=existing_order.get("merchantUpiId"),
                merchantName=existing_order.get("merchantName"),
                razorpayKeyId=existing_order.get("razorpayKeyId"),
            )

    plan_cfg = PLAN_CONFIG[target_plan]
    total_amount = int(plan_cfg["price"])
    amount_paise = total_amount * 100
    subtotal = float(plan_cfg["subtotal"])
    gst_amount = float(plan_cfg["taxAmount"])

    settings = get_settings()
    rzp_id = settings.RAZORPAY_KEY_ID.strip()
    rzp_secret = settings.RAZORPAY_KEY_SECRET.strip()
    merchant_upi_id = settings.MERCHANT_UPI_ID.strip() or "YOUR_UPI_ID_HERE"
    merchant_name = settings.MERCHANT_NAME.strip() or "PayPulse"
    upi_uri: Optional[str] = None

    if rzp_id and rzp_secret:
        try:
            order_id = _create_razorpay_order_sync(
                key_id=rzp_id,
                key_secret=rzp_secret,
                amount_paise=amount_paise,
                receipt=f"pp_{org_id[:8]}_{secrets.token_hex(4)}",
                notes={"organizationId": org_id, "plan": target_plan},
            )
            gateway_mode = "RAZORPAY"
            public_key: Optional[str] = rzp_id
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Unable to initialize Razorpay order: {exc}",
            )
    else:
        order_id = f"order_paypulse_{secrets.token_hex(8)}"
        gateway_mode = "DIRECT_UPI"
        public_key = None
        upi_uri = (
            f"upi://pay?pa={quote(merchant_upi_id, safe='@._-')}"
            f"&pn={quote(merchant_name, safe='')}"
            f"&am={total_amount}&cu=INR"
            f"&tn={quote(order_id, safe='')}"
        )

    now = datetime.now(timezone.utc)
    order_doc = {
        "organizationId": org_id,
        "orderId": order_id,
        "planName": target_plan,
        "amountPaise": amount_paise,
        "currency": "INR",
        "subtotal": subtotal,
        "gstAmount": gst_amount,
        "totalAmount": total_amount,
        "gatewayMode": gateway_mode,
        "upiUri": upi_uri,
        "merchantUpiId": merchant_upi_id if gateway_mode == "DIRECT_UPI" else None,
        "merchantName": merchant_name if gateway_mode == "DIRECT_UPI" else None,
        "razorpayKeyId": public_key,
        "idempotencyKey": idempotency_key,
        "status": "CREATED",
        "createdBy": current_user["name"],
        "createdAt": now,
    }
    await db.payment_orders.insert_one(order_doc)

    return CreateOrderResponse(
        orderId=order_id,
        amountPaise=amount_paise,
        currency="INR",
        planName=target_plan,
        subtotal=subtotal,
        gstAmount=gst_amount,
        totalAmount=total_amount,
        gatewayMode=gateway_mode,
        upiUri=upi_uri,
        merchantUpiId=merchant_upi_id if gateway_mode == "DIRECT_UPI" else None,
        merchantName=merchant_name if gateway_mode == "DIRECT_UPI" else None,
        razorpayKeyId=public_key,
    )


@router.post("/verify-payment", response_model=UpgradeResponse)
async def verify_payment(
    payload: VerifyPaymentRequest,
    idempotency_key_header: Optional[str] = Header(
        default=None, alias="Idempotency-Key"
    ),
    current_user: Dict[str, Any] = Depends(require_roles("Owner")),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]
    idempotency_key = (
        idempotency_key_header or payload.idempotencyKey or None
    )

    # Idempotency guard: never charge or generate duplicate invoices
    if idempotency_key:
        existing_invoice = await db.invoices.find_one(
            {"organizationId": org_id, "idempotencyKey": idempotency_key}
        )
        if existing_invoice:
            latest_org = await db.organizations.find_one({"_id": ObjectId(org_id)})
            return UpgradeResponse(
                message="Payment already verified for this checkout session (idempotent)",
                organization=serialize_organization(latest_org),
                invoice=serialize_invoice(existing_invoice),
            )

    order_doc = await db.payment_orders.find_one(
        {"organizationId": org_id, "orderId": payload.orderId}
    )
    if not order_doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment order was not found for this workspace",
        )

    if order_doc.get("status") == "PAID":
        existing_by_order = await db.invoices.find_one(
            {"organizationId": org_id, "orderId": payload.orderId}
        )
        if existing_by_order:
            latest_org = await db.organizations.find_one({"_id": ObjectId(org_id)})
            return UpgradeResponse(
                message="Order already captured and applied (idempotent)",
                organization=serialize_organization(latest_org),
                invoice=serialize_invoice(existing_by_order),
            )

    gateway_mode = order_doc.get("gatewayMode", "DIRECT_UPI")
    clean_payment_id = (payload.paymentId or "").strip()
    clean_utr: Optional[str] = None

    if gateway_mode == "RAZORPAY":
        settings = get_settings()
        rzp_secret = settings.RAZORPAY_KEY_SECRET.strip()
        if not payload.signature or not rzp_secret or not clean_payment_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_SIGNATURE",
                    "message": "Missing Razorpay payment ID or signature",
                },
            )
        expected_sig = hmac.new(
            rzp_secret.encode("utf-8"),
            f"{payload.orderId}|{clean_payment_id}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected_sig, payload.signature.strip()):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_SIGNATURE",
                    "message": "Payment signature verification failed",
                },
            )
    else:
        if not payload.isDemoSimulation:
            raw_utr = (payload.utrNumber or "").strip()
            if not re.fullmatch(r"\d{12}", raw_utr):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "INVALID_UTR",
                        "message": "Please enter a valid 12-digit UPI UTR / Reference Number.",
                    },
                )
            dup_utr = await db.invoices.find_one({"utrNumber": raw_utr}) or await db.payment_orders.find_one(
                {"utrNumber": raw_utr, "status": "PAID"}
            )
            if dup_utr:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "code": "DUPLICATE_UTR",
                        "message": f"UTR {raw_utr} has already been used for an existing payment.",
                    },
                )
            clean_utr = raw_utr
            if not clean_payment_id:
                clean_payment_id = f"pay_utr_{raw_utr}"
        else:
            if not clean_payment_id:
                clean_payment_id = f"pay_demo_{secrets.token_hex(6)}"
            elif not clean_payment_id.startswith("pay_") or len(clean_payment_id) < 8:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "INVALID_PAYMENT_ID",
                        "message": "Malformed simulated gateway payment ID",
                    },
                )

    # Atomic claim prevents concurrent replay on the same order
    claim_res = await db.payment_orders.update_one(
        {"_id": order_doc["_id"], "status": "CREATED"},
        {
            "$set": {
                "status": "PAID",
                "paymentId": clean_payment_id,
                **({"utrNumber": clean_utr} if clean_utr else {}),
                "paymentMethod": payload.paymentMethod.strip(),
                "paymentDetails": payload.paymentDetails.strip(),
                "paidAt": datetime.now(timezone.utc),
            }
        },
    )
    if claim_res.modified_count == 0:
        existing_by_order = await db.invoices.find_one(
            {"organizationId": org_id, "orderId": payload.orderId}
        )
        if existing_by_order:
            latest_org = await db.organizations.find_one({"_id": ObjectId(org_id)})
            return UpgradeResponse(
                message="Order already captured and applied (idempotent)",
                organization=serialize_organization(latest_org),
                invoice=serialize_invoice(existing_by_order),
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Payment order could not be captured",
        )

    target_plan = order_doc["planName"]
    current_plan = org_doc.get("plan", "FREE")
    return await _apply_plan_upgrade(
        db,
        org_id=org_id,
        current_plan=current_plan,
        target_plan=target_plan,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        idempotency_key=idempotency_key or order_doc.get("idempotencyKey"),
        order_id=payload.orderId,
        payment_id=clean_payment_id,
        utr_number=clean_utr,
        payment_method=payload.paymentMethod.strip(),
        payment_details=payload.paymentDetails.strip(),
        gateway_mode=gateway_mode,
    )


@router.post("/upgrade", response_model=UpgradeResponse)
async def upgrade_plan(
    payload: Optional[UpgradeRequest] = Body(default=None),
    idempotency_key_header: Optional[str] = Header(
        default=None, alias="Idempotency-Key"
    ),
    current_user: Dict[str, Any] = Depends(require_roles("Owner")),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]

    target_plan = payload.targetPlan if payload else "PRO"
    idempotency_key = (
        idempotency_key_header
        or (payload.idempotencyKey if payload else None)
        or None
    )

    if idempotency_key:
        existing_invoice = await db.invoices.find_one(
            {"organizationId": org_id, "idempotencyKey": idempotency_key}
        )
        if existing_invoice:
            latest_org = await db.organizations.find_one({"_id": ObjectId(org_id)})
            return UpgradeResponse(
                message="Workspace already upgraded for this checkout request (idempotent)",
                organization=serialize_organization(latest_org),
                invoice=serialize_invoice(existing_invoice),
            )

    current_plan = org_doc.get("plan", "FREE")
    if PLAN_ORDER.get(target_plan, 0) <= PLAN_ORDER.get(current_plan, 0):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_UPGRADE",
                "message": f"Workspace is already on the {current_plan} plan.",
            },
        )

    return await _apply_plan_upgrade(
        db,
        org_id=org_id,
        current_plan=current_plan,
        target_plan=target_plan,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        idempotency_key=idempotency_key,
    )


@router.post("/downgrade", response_model=DowngradeResponse)
async def downgrade_plan(
    payload: Optional[DowngradeRequest] = Body(default=None),
    current_user: Dict[str, Any] = Depends(require_roles("Owner")),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]

    current_plan = org_doc.get("plan", "FREE")
    target_plan = payload.targetPlan if payload else "FREE"

    if PLAN_ORDER.get(target_plan, 0) >= PLAN_ORDER.get(current_plan, 0):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_DOWNGRADE",
                "message": f"Cannot downgrade from {current_plan} to {target_plan}.",
            },
        )

    target_cfg = PLAN_CONFIG[target_plan]
    member_count = await count_org_members(db, org_id)
    task_count = await db.tasks.count_documents({"organizationId": org_id})

    excess_members = max(0, member_count - target_cfg["memberLimit"])
    excess_tasks = max(0, task_count - target_cfg["taskLimit"])

    if excess_members > 0 or excess_tasks > 0:
        reasons = []
        if excess_members > 0:
            reasons.append(
                f"remove {excess_members} member(s) (active: {member_count}, {target_plan} limit: {target_cfg['memberLimit']})"
            )
        if excess_tasks > 0:
            reasons.append(
                f"remove {excess_tasks} task(s) (active: {task_count}, {target_plan} limit: {target_cfg['taskLimit']})"
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "DOWNGRADE_BLOCKED",
                "message": f"Cannot downgrade to {target_plan} yet: please {' and '.join(reasons)} first.",
                "excessMembers": excess_members,
                "excessTasks": excess_tasks,
                "memberCount": member_count,
                "taskCount": task_count,
            },
        )

    await db.organizations.update_one(
        {"_id": ObjectId(org_id)},
        {
            "$set": {
                "plan": target_plan,
                "memberLimit": target_cfg["memberLimit"],
                "taskLimit": target_cfg["taskLimit"],
                "vaultLimit": target_cfg["vaultLimit"],
            }
        },
    )

    updated_org = await db.organizations.find_one({"_id": ObjectId(org_id)})
    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="PLAN_DOWNGRADED",
        details=f"Downgraded workspace from {current_plan} to {target_plan} plan",
    )

    return DowngradeResponse(
        message=f"Workspace downgraded to {target_plan} plan",
        organization=serialize_organization(updated_org),
    )


@router.get("/invoices", response_model=List[InvoiceResponse])
async def list_invoices(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    cursor = db.invoices.find({"organizationId": org_id}).sort("createdAt", -1)
    docs = await cursor.to_list(length=200)
    return [serialize_invoice(doc) for doc in docs]
