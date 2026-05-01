import smtplib
import os
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import Optional

def send_order_completed_email(
    client_email: str,
    client_name: str,
    order_number: str,
    device_brand: str,
    device_model: str,
    final_cost: Optional[float],
) -> bool:
    """
    Отправляет клиенту письмо о завершении ремонта.
    Возвращает True при успехе, False при ошибке.
    """
    # Читаем настройки здесь — после того как load_dotenv() уже выполнился
    SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM_NAME = os.getenv("SMTP_FROM_NAME", "Сервисный центр")

    if not SMTP_USER or not SMTP_PASSWORD:
        print("[EMAIL] SMTP_USER или SMTP_PASSWORD не настроены — письмо не отправлено.")
        return False

    if not client_email:
        print(f"[EMAIL] У клиента {client_name} не указан email — письмо не отправлено.")
        return False

    cost_line = f"{final_cost:.2f} руб." if final_cost is not None else "уточните у администратора"

    subject = f"Ваш заказ #{order_number} готов к выдаче!"

    html_body = f"""
    <html>
    <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: auto;">
        <div style="background:#4CAF50; padding: 20px; border-radius: 8px 8px 0 0;">
            <h2 style="color: white; margin: 0;">✅ Ремонт завершён!</h2>
        </div>
        <div style="border: 1px solid #ddd; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
            <p>Здравствуйте, <strong>{client_name}</strong>!</p>
            <p>Рады сообщить, что ремонт вашего устройства завершён и готово к выдаче.</p>

            <table style="width:100%; border-collapse: collapse; margin: 16px 0;">
                <tr style="background: #f9f9f9;">
                    <td style="padding: 10px; border: 1px solid #eee; font-weight: bold;">Номер заказа</td>
                    <td style="padding: 10px; border: 1px solid #eee;">#{order_number}</td>
                </tr>
                <tr>
                    <td style="padding: 10px; border: 1px solid #eee; font-weight: bold;">Устройство</td>
                    <td style="padding: 10px; border: 1px solid #eee;">{device_brand} {device_model}</td>
                </tr>
                <tr style="background: #f9f9f9;">
                    <td style="padding: 10px; border: 1px solid #eee; font-weight: bold;">Итоговая стоимость</td>
                    <td style="padding: 10px; border: 1px solid #eee;"><strong>{cost_line}</strong></td>
                </tr>
            </table>

            <p>Вы можете забрать устройство в рабочее время нашего сервисного центра.</p>
            <p>Если у вас есть вопросы — свяжитесь с нами.</p>

            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
            <p style="font-size: 12px; color: #999;">
                Это автоматическое письмо. Пожалуйста, не отвечайте на него.
            </p>
        </div>
    </body>
    </html>
    """

    text_body = (
        f"Здравствуйте, {client_name}!\n\n"
        f"Ремонт вашего устройства завершён.\n"
        f"Номер заказа: #{order_number}\n"
        f"Устройство: {device_brand} {device_model}\n"
        f"Итоговая стоимость: {cost_line}\n\n"
        f"Приходите забрать устройство в рабочее время."
    )

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"{SMTP_FROM_NAME} <{SMTP_USER}>"
    msg["To"] = client_email
    msg.attach(MIMEText(text_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    try:
        if SMTP_PORT == 465:
            # Для порта 465 используем SMTP_SSL
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT) as server:
                server.login(SMTP_USER, SMTP_PASSWORD)
                server.sendmail(SMTP_USER, client_email, msg.as_string())
        else:
            # Для порта 587 используем обычный SMTP + starttls
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
                server.ehlo()
                server.starttls()
                server.login(SMTP_USER, SMTP_PASSWORD)
                server.sendmail(SMTP_USER, client_email, msg.as_string())

        print(f"[EMAIL] Письмо успешно отправлено клиенту {client_name} на {client_email}.")
        return True
    except smtplib.SMTPAuthenticationError:
        print("[EMAIL] Ошибка аутентификации SMTP. Проверьте SMTP_USER и SMTP_PASSWORD.")
    except smtplib.SMTPConnectError:
        print(f"[EMAIL] Не удалось подключиться к SMTP-серверу {SMTP_HOST}:{SMTP_PORT}.")
    except Exception as e:
        print(f"[EMAIL] Неизвестная ошибка при отправке письма: {e}")
    return False