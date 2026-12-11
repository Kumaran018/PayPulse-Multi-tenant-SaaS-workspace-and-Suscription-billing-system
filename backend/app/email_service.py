import asyncio
from email.message import EmailMessage
import logging
import smtplib
import socket
from typing import Any, Dict, Optional
from urllib.parse import urlparse

from app.config import get_settings

logger = logging.getLogger("paypulse.email")


def detect_lan_ip() -> Optional[str]:
    """Best-effort LAN IP detection so invite URLs work from mobile/other laptops on Wi-Fi."""
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.4)
        sock.connect(("8.8.8.8", 80))
        ip = sock.getsockname()[0]
        sock.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    return None


def build_invite_url(
    token: str,
    frontend_origin: Optional[str] = None,
    prefer_lan: bool = False,
) -> str:
    settings = get_settings()
    base = (frontend_origin or settings.FRONTEND_URL or "http://localhost:5173").rstrip("/")
    parsed = urlparse(base)
    if prefer_lan and parsed.hostname in ("localhost", "127.0.0.1"):
        lan_ip = detect_lan_ip()
        if lan_ip:
            port = f":{parsed.port}" if parsed.port else ":5173"
            scheme = parsed.scheme or "http"
            base = f"{scheme}://{lan_ip}{port}"
    return f"{base}/accept-invite/{token}"


def _test_smtp_sync(
    *,
    host: str,
    port: int,
    user: str,
    password: str,
    use_tls: bool,
) -> None:
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=10) as server:
            server.login(user, password)
    else:
        with smtplib.SMTP(host, port, timeout=10) as server:
            if use_tls:
                server.starttls()
            server.login(user, password)


async def test_smtp_connection(
    *,
    host: str,
    port: int,
    user: str,
    password: str,
    use_tls: bool = True,
) -> Dict[str, Any]:
    try:
        await asyncio.to_thread(
            _test_smtp_sync,
            host=host,
            port=port,
            user=user,
            password=password,
            use_tls=use_tls,
        )
        return {"ok": True, "message": "SMTP authentication succeeded."}
    except smtplib.SMTPAuthenticationError:
        return {
            "ok": False,
            "message": (
                "Gmail/SMTP rejected the username or password. For Gmail, enable 2-Step "
                "Verification and generate a 16-character App Password at myaccount.google.com/apppasswords."
            ),
        }
    except Exception as exc:
        return {
            "ok": False,
            "message": f"Could not connect to SMTP server ({exc}).",
        }


def _send_smtp_sync(
    *,
    host: str,
    port: int,
    user: str,
    password: str,
    sender: str,
    use_tls: bool,
    recipient: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = sender
    msg["To"] = recipient
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=10) as server:
            server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=10) as server:
            if use_tls:
                server.starttls()
            server.login(user, password)
            server.send_message(msg)


async def send_invite_email(
    *,
    recipient_email: str,
    company_name: str,
    role: str,
    invited_by: str,
    invite_url: str,
    smtp_override: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Attempt real SMTP delivery if configured in workspace DB or .env."""
    settings = get_settings()
    override = smtp_override or {}
    host = (override.get("smtpHost") or settings.SMTP_HOST or "").strip()
    user = (override.get("smtpUser") or settings.SMTP_USER or "").strip()
    password = (override.get("smtpPassword") or settings.SMTP_PASSWORD or "").strip()
    port = int(override.get("smtpPort") or settings.SMTP_PORT or 587)
    use_tls = (
        bool(override["useTls"])
        if "useTls" in override
        else bool(settings.SMTP_USE_TLS)
    )
    from_email = (override.get("fromEmail") or settings.SMTP_FROM_EMAIL or "").strip()

    if not host or not user or not password:
        return {
            "sent": False,
            "status": "smtp_not_configured",
            "message": (
                "Invite link generated! Click 'Send via Gmail (Web)', 'WhatsApp Web', "
                "or 'Copy Invite Message' below — or click 'Setup Auto-Email (Gmail)' "
                "once to send emails automatically in the background."
            ),
        }

    sender = from_email or user
    subject = f"Invitation to join {company_name} on PayPulse ({role})"

    text_body = (
        f"Hi,\n\n"
        f"{invited_by} invited you to join {company_name} on PayPulse as {role}.\n\n"
        f"Open this link on your laptop or mobile browser to accept the invitation:\n"
        f"{invite_url}\n\n"
        f"If you are on a different device on the same Wi-Fi, make sure both servers are reachable "
        f"on the host IP above.\n\n"
        f"— PayPulse Workspace"
    )

    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#120B18;color:#F8FAFC;border-radius:16px;border:1px solid #2D1F3D;">
      <div style="font-size:18px;font-weight:800;letter-spacing:0.5px;margin-bottom:16px;">
        PAY<span style="color:#D9F94C;">PULSE</span>
      </div>
      <h2 style="margin:0 0 10px;font-size:20px;color:#FFFFFF;">You&apos;re invited to {company_name}</h2>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#CBD5E1;">
        <strong>{invited_by}</strong> invited you to collaborate in the <strong>{company_name}</strong> workspace as <strong>{role}</strong>.
      </p>
      <a href="{invite_url}" style="display:inline-block;padding:12px 22px;background:#D9F94C;color:#120B18;font-weight:700;font-size:14px;text-decoration:none;border-radius:10px;">
        Accept Invitation &amp; Join Team
      </a>
      <p style="margin:18px 0 6px;font-size:12px;color:#94A3B8;">Or copy and open this link in your browser:</p>
      <p style="margin:0;font-size:12px;word-break:break-all;color:#C9C4FF;">{invite_url}</p>
    </div>
    """

    try:
        await asyncio.to_thread(
            _send_smtp_sync,
            host=host,
            port=port,
            user=user,
            password=password,
            sender=sender,
            use_tls=use_tls,
            recipient=recipient_email,
            subject=subject,
            text_body=text_body,
            html_body=html_body,
        )
        return {
            "sent": True,
            "status": "sent",
            "message": f"Invitation email sent to {recipient_email}.",
        }
    except Exception as exc:
        logger.warning("Failed to send invite email to %s: %s", recipient_email, exc)
        return {
            "sent": False,
            "status": "failed",
            "message": (
                f"Invite link created, but SMTP email delivery failed ({exc}). "
                "Use 'Send via Gmail (Web)', 'WhatsApp Web', or 'Copy Link' below."
            ),
        }
