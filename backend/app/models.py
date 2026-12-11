from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field

RoleType = str
AssignableRoleType = str
AccessLevelType = Literal["Management", "Contributor"]
MANAGEMENT_ROLES = (
    "Owner",
    "Admin",
    "CEO",
    "CTO",
    "CFO",
    "COO",
    "VP of Engineering",
    "Director",
    "Senior Manager",
    "Manager",
    "Engineering Manager",
    "Product Manager",
    "Project Manager",
    "Team Lead",
    "HR Manager",
    "Finance Manager",
    "Operations Manager",
    "Sales Manager",
    "Marketing Lead",
)
PlanType = Literal["FREE", "PRO", "BUSINESS", "ENTERPRISE", "UNLIMITED"]
PaidPlanType = Literal["PRO", "BUSINESS", "ENTERPRISE", "UNLIMITED"]
TaskStatusType = Literal["Todo", "In Progress", "Done"]
VaultVisibilityType = Literal["ALL_MEMBERS", "ADMIN_ONLY"]
InviteStatusType = Literal["PENDING", "ACCEPTED"]

PLAN_ORDER = {
    "FREE": 0,
    "PRO": 1,
    "BUSINESS": 2,
    "ENTERPRISE": 3,
    "UNLIMITED": 4,
}

PLAN_CONFIG = {
    "FREE": {
        "planName": "FREE",
        "memberLimit": 10,
        "taskLimit": 25,
        "vaultLimit": 5,
        "price": 0,
        "subtotal": 0.0,
        "taxRate": 18,
        "taxAmount": 0.0,
    },
    "PRO": {
        "planName": "PRO",
        "memberLimit": 30,
        "taskLimit": 150,
        "vaultLimit": 50,
        "price": 999,
        "subtotal": 846.61,
        "taxRate": 18,
        "taxAmount": 152.39,
    },
    "BUSINESS": {
        "planName": "BUSINESS",
        "memberLimit": 60,
        "taskLimit": 400,
        "vaultLimit": 150,
        "price": 2500,
        "subtotal": 2118.64,
        "taxRate": 18,
        "taxAmount": 381.36,
    },
    "ENTERPRISE": {
        "planName": "ENTERPRISE",
        "memberLimit": 120,
        "taskLimit": 1000,
        "vaultLimit": 500,
        "price": 5000,
        "subtotal": 4237.29,
        "taxRate": 18,
        "taxAmount": 762.71,
    },
    "UNLIMITED": {
        "planName": "UNLIMITED",
        "memberLimit": -1,
        "taskLimit": -1,
        "vaultLimit": -1,
        "price": 12000,
        "subtotal": 10169.49,
        "taxRate": 18,
        "taxAmount": 1830.51,
    },
}


# ---------- Auth Schemas ----------

class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    companyName: str = Field(..., min_length=2, max_length=100)


class MemberRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    companyName: str = Field(..., min_length=2, max_length=200)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)
    portal: Optional[Literal["owner", "member"]] = None


class UserProfile(BaseModel):
    id: str
    name: str
    email: EmailStr
    organizationId: str
    role: RoleType


class OrganizationProfile(BaseModel):
    id: str
    companyName: str
    ownerId: str
    plan: PlanType
    memberLimit: int
    taskLimit: int
    vaultLimit: int = 2


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile
    organization: OrganizationProfile


# ---------- Workspace & Multi-Workspace Schemas ----------

class WorkspaceResponse(BaseModel):
    organization: OrganizationProfile
    memberCount: int
    memberLimit: int
    taskCount: int
    taskLimit: int
    vaultCount: int
    vaultLimit: int


class CreateWorkspaceRequest(BaseModel):
    companyName: str = Field(..., min_length=2, max_length=100)


class WorkspaceMembershipItem(BaseModel):
    organizationId: str
    companyName: str
    plan: PlanType
    role: RoleType
    memberLimit: int
    taskLimit: int
    vaultLimit: int
    isActive: bool


# ---------- Task Schemas ----------

class TaskAssignee(BaseModel):
    userId: str
    name: str
    role: Optional[str] = None


class TaskCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    description: str = Field(default="", max_length=2000)
    privateNotes: str = Field(default="", max_length=2000)
    assignedTo: Optional[str] = None
    assignedToUserId: Optional[str] = None
    status: TaskStatusType = "Todo"


class TaskUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    description: Optional[str] = Field(default=None, max_length=2000)
    privateNotes: Optional[str] = Field(default=None, max_length=2000)
    assignedTo: Optional[str] = None
    assignedToUserId: Optional[str] = None
    status: Optional[TaskStatusType] = None


class TaskResponse(BaseModel):
    id: str
    organizationId: str
    title: str
    description: str
    privateNotes: str
    assignedTo: Optional[TaskAssignee] = None
    assigneeName: Optional[str] = None
    assigneeRole: Optional[str] = None
    status: TaskStatusType
    createdAt: datetime


# ---------- Team & Invite Schemas ----------

class TeamMemberResponse(BaseModel):
    id: str
    name: str
    email: EmailStr
    organizationId: str
    role: RoleType


class AddMemberRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: EmailStr
    tempPassword: str = Field(..., min_length=6, max_length=128)
    role: str = Field(default="Member", min_length=2, max_length=60)
    accessLevel: Optional[AccessLevelType] = None


class UpdateMemberRoleRequest(BaseModel):
    role: str = Field(..., min_length=2, max_length=60)
    accessLevel: Optional[AccessLevelType] = None


class CreateInviteRequest(BaseModel):
    email: EmailStr
    role: str = Field(default="Member", min_length=2, max_length=60)
    accessLevel: Optional[AccessLevelType] = None
    frontendOrigin: Optional[str] = Field(default=None, max_length=200)
    phone: Optional[str] = Field(default=None, max_length=25)
    frontendOrigin: Optional[str] = Field(default=None, max_length=200)


class CustomRoleCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=60)
    accessLevel: AccessLevelType = "Contributor"
    description: str = Field(default="", max_length=200)


class CustomRoleResponse(BaseModel):
    id: str
    organizationId: str
    name: str
    accessLevel: AccessLevelType
    description: str
    createdAt: datetime


class InviteResponse(BaseModel):
    id: str
    organizationId: str
    companyName: str
    email: EmailStr
    role: AssignableRoleType
    token: str
    status: InviteStatusType
    invitedBy: str
    createdAt: datetime
    inviteUrl: Optional[str] = None
    phone: Optional[str] = None
    emailSent: bool = False
    emailStatus: str = "not_sent"
    emailMessage: Optional[str] = None


class SmtpConfigRequest(BaseModel):
    smtpHost: str = Field(default="smtp.gmail.com", min_length=3, max_length=120)
    smtpPort: int = Field(default=587, ge=1, le=65535)
    smtpUser: EmailStr
    smtpPassword: str = Field(..., min_length=4, max_length=200)
    fromEmail: Optional[str] = Field(default="", max_length=160)
    useTls: bool = True


class SmtpConfigStatusResponse(BaseModel):
    configured: bool
    smtpHost: str = ""
    smtpPort: int = 587
    smtpUser: str = ""
    fromEmail: str = ""
    inviteUrl: Optional[str] = None
    emailSent: bool = False
    emailStatus: str = "not_sent"
    emailMessage: Optional[str] = None


class AcceptInviteRequest(BaseModel):
    email: Optional[EmailStr] = None
    name: Optional[str] = Field(default=None, max_length=80)
    password: Optional[str] = Field(default=None, min_length=6, max_length=128)


# ---------- Private Vault Schemas ----------

class VaultNoteCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=140)
    content: str = Field(..., min_length=1, max_length=4000)
    visibility: VaultVisibilityType = "ALL_MEMBERS"


class VaultNoteResponse(BaseModel):
    id: str
    organizationId: str
    title: str
    content: str
    visibility: VaultVisibilityType
    createdBy: str
    createdAt: datetime


# ---------- Audit Log Schemas ----------

class AuditLogResponse(BaseModel):
    id: str
    organizationId: str
    actorName: str
    actorRole: str
    action: str
    details: str
    timestamp: datetime


# ---------- Billing Schemas ----------

class CreateOrderRequest(BaseModel):
    plan: PaidPlanType = "PRO"
    idempotencyKey: Optional[str] = Field(default=None, max_length=128)


class CreateOrderResponse(BaseModel):
    orderId: str
    amountPaise: int
    currency: Literal["INR"] = "INR"
    planName: str
    subtotal: float
    gstAmount: float
    totalAmount: int
    gatewayMode: Literal["RAZORPAY", "DIRECT_UPI"]
    upiUri: Optional[str] = None
    merchantUpiId: Optional[str] = None
    merchantName: Optional[str] = None
    razorpayKeyId: Optional[str] = None


class VerifyPaymentRequest(BaseModel):
    orderId: str = Field(..., min_length=4, max_length=128)
    paymentId: Optional[str] = Field(default=None, max_length=128)
    signature: Optional[str] = Field(default=None, max_length=256)
    utrNumber: Optional[str] = Field(default=None, max_length=32)
    isDemoSimulation: bool = False
    paymentMethod: str = Field(..., min_length=2, max_length=80)
    paymentDetails: str = Field(default="", max_length=160)
    idempotencyKey: Optional[str] = Field(default=None, max_length=128)


class UpgradeRequest(BaseModel):
    idempotencyKey: Optional[str] = Field(default=None, max_length=128)
    targetPlan: PaidPlanType = "PRO"


class DowngradeRequest(BaseModel):
    targetPlan: PlanType = "FREE"


class InvoiceResponse(BaseModel):
    id: str
    organizationId: str
    invoiceNumber: str
    planName: str
    amount: int
    subtotal: float = 846.61
    taxRate: int = 18
    taxAmount: float = 152.39
    status: Literal["PAID"]
    createdAt: datetime
    companyName: Optional[str] = None
    description: Optional[str] = None
    idempotencyKey: Optional[str] = None
    orderId: Optional[str] = None
    paymentId: Optional[str] = None
    utrNumber: Optional[str] = None
    paymentMethod: Optional[str] = None
    paymentDetails: Optional[str] = None
    gatewayMode: Optional[str] = None


class UpgradeResponse(BaseModel):
    message: str
    organization: OrganizationProfile
    invoice: InvoiceResponse


class DowngradeResponse(BaseModel):
    message: str
    organization: OrganizationProfile


# ---------- Direct Messaging Schemas ----------

class DirectMessageCreateRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=2000)


class DirectMessageResponse(BaseModel):
    id: str
    organizationId: str
    senderId: str
    senderName: str
    senderRole: str
    recipientId: str
    recipientName: str
    content: str
    isRead: bool = False
    createdAt: datetime


class DirectChatThreadResponse(BaseModel):
    peerId: str
    peerName: str
    peerEmail: EmailStr
    peerRole: str
    lastMessage: Optional[str] = None
    lastMessageAt: Optional[datetime] = None
    lastSenderId: Optional[str] = None
    unreadCount: int = 0


# ---------- Demo Seed & Developer API Key Schemas ----------

class SeedDemoResponse(BaseModel):
    message: str
    tasksCreated: int
    vaultNotesCreated: int
    transfersCreated: int = 0


class ApiKeyCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=60)
    scopes: List[str] = Field(default_factory=lambda: ["tasks:read", "tasks:write", "webhooks:send"])


class ApiKeyResponse(BaseModel):
    id: str
    organizationId: str
    name: str
    prefix: str
    scopes: List[str]
    createdBy: str
    createdAt: datetime
    lastUsedAt: Optional[datetime] = None


class ApiKeyCreatedResponse(ApiKeyResponse):
    secretKey: str


class WebhookTestRequest(BaseModel):
    targetUrl: str = Field(
        default="https://hooks.paypulse.example/webhook",
        min_length=8,
        max_length=300,
    )
    event: str = Field(default="task.created", min_length=3, max_length=60)


class WebhookTestResponse(BaseModel):
    statusCode: int
    statusText: str
    deliveryId: str
    latencyMs: int
    signature: str
    targetUrl: str
    event: str
    payload: Dict[str, Any]
    deliveredAt: datetime


# ---------- File Transfers Schemas ----------

TransferFormatCategory = Literal["WORD", "EXCEL", "PPT", "PDF", "ZIP", "FILE"]


class TransferFileItem(BaseModel):
    id: str
    originalName: str
    extension: str
    formatCategory: TransferFormatCategory
    mimeType: str
    sizeBytes: int


class TransferResponse(BaseModel):
    id: str
    organizationId: str
    title: str
    message: str = ""
    senderId: str
    senderName: str
    senderRole: str
    recipientId: Optional[str] = None
    recipientIds: List[str] = Field(default_factory=list)
    recipientName: str = "All Workspace Members"
    recipientRole: Optional[str] = None
    isBroadcast: bool = True
    isSeen: bool = False
    totalSizeBytes: int
    fileCount: int
    files: List[TransferFileItem]
    createdAt: datetime
