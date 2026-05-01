from sqlalchemy.orm import Session
from datetime import datetime
import tempfile
import os
import openpyxl
from openpyxl.styles import Font, Alignment
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from docx import Document
from docx.shared import Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt
from . import database_models


# Регистрируем шрифт, поддерживающий кириллицу
def register_fonts():
    try:
        # Попробуем использовать стандартные шрифты Windows, которые поддерживают кириллицу
        font_paths = [
            # Windows
            "C:/Windows/Fonts/arial.ttf",
            "C:/Windows/Fonts/times.ttf",
            # Linux
            "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
            # macOS
            "/Library/Fonts/Arial.ttf",
            "/System/Library/Fonts/Times.ttf"
        ]

        for font_path in font_paths:
            if os.path.exists(font_path):
                pdfmetrics.registerFont(TTFont('Arial', font_path))
                return 'Arial'

        # Если системные шрифты не найдены, попробуем использовать шрифт из пакета
        try:
            from reportlab.rl_config import TTFSearchPath
            for font_dir in TTFSearchPath:
                arial_path = os.path.join(font_dir, 'Arial.ttf')
                if os.path.exists(arial_path):
                    pdfmetrics.registerFont(TTFont('Arial', arial_path))
                    return 'Arial'
        except:
            pass

        # Если ничего не найдено, используем встроенный шрифт Helvetica (ограниченная поддержка кириллицы)
        return 'Helvetica'
    except Exception as e:
        print(f"Ошибка при регистрации шрифтов: {e}")
        return 'Helvetica'


# Регистрируем шрифт при импорте модуля
FONT_NAME = register_fonts()
print(f"Используется шрифт: {FONT_NAME}")


async def generate_acceptance_act(db: Session, order_id: int, format: str):
    # Получаем данные заказа
    order = db.query(database_models.RepairOrder).filter(database_models.RepairOrder.id == order_id).first()
    if not order:
        raise Exception("Заказ не найден")

    device = db.query(database_models.Device).filter(database_models.Device.id == order.device_id).first()
    client = db.query(database_models.Client).filter(
        database_models.Client.id == device.client_id).first() if device else None

    if format == "docx":
        return _create_acceptance_act_docx(order, device, client)
    elif format == "pdf":
        return _create_acceptance_act_pdf(order, device, client)
    else:
        raise Exception("Неподдерживаемый формат")


async def generate_orders_list(db: Session, format: str):
    # Получаем все заказы
    orders = db.query(database_models.RepairOrder).all()

    if format == "xlsx":
        return _create_orders_list_xlsx(orders, db)
    elif format == "pdf":
        return _create_orders_list_pdf(orders, db)
    else:
        raise Exception("Неподдерживаемый формат")


async def generate_certificate(format: str):
    if format == "pdf":
        return _create_certificate_pdf()
    else:
        raise Exception("Неподдерживаемый формат")


def _create_acceptance_act_docx(order, device, client):
    """Создание акта приема-передачи в формате DOCX"""
    try:
        temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.docx')

        # Создаем новый документ
        doc = Document()

        # Заголовок
        title = doc.add_heading('АКТ ПРИЕМА-ПЕРЕДАЧИ ОБОРУДОВАНИЯ В РЕМОНТ', 0)
        title.alignment = WD_ALIGN_PARAGRAPH.CENTER

        # Дата и номер заказа
        doc.add_paragraph(f"Дата составления: {datetime.now().strftime('%d.%m.%Y')}")
        doc.add_paragraph(f"Номер заказа: {order.order_number}")
        doc.add_paragraph()

        # Информация о клиенте
        doc.add_heading('Информация о клиенте:', level=2)
        doc.add_paragraph(f"ФИО: {client.full_name if client else 'Не указан'}")
        doc.add_paragraph(f"Телефон: {client.phone if client else 'Не указан'}")
        if client and client.email:
            doc.add_paragraph(f"Email: {client.email}")
        if client and client.company_name:
            doc.add_paragraph(f"Компания: {client.company_name}")
        doc.add_paragraph()

        # Информация об оборудовании
        doc.add_heading('Информация об оборудовании:', level=2)
        doc.add_paragraph(f"Тип устройства: {device.device_type if device else 'Не указан'}")
        doc.add_paragraph(f"Производитель: {device.brand if device else 'Не указан'}")
        doc.add_paragraph(f"Модель: {device.model if device else 'Не указан'}")
        if device and device.serial_number:
            doc.add_paragraph(f"Серийный номер: {device.serial_number}")
        doc.add_paragraph(f"Описание проблемы: {device.problem_description if device else 'Не указана'}")
        if device and device.accessories:
            doc.add_paragraph(f"Комплектация: {device.accessories}")
        doc.add_paragraph()

        # Условия ремонта
        doc.add_heading('Условия ремонта:', level=2)
        doc.add_paragraph(f"Предварительная диагностика: {order.diagnosis or 'Не проведена'}")
        if order.estimated_cost:
            doc.add_paragraph(f"Предварительная стоимость ремонта: {order.estimated_cost} руб.")
        doc.add_paragraph(f"Приоритет: {_get_priority_text(order.priority)}")
        doc.add_paragraph()

        # Таблица для подписей
        table = doc.add_table(rows=2, cols=2)
        table.style = 'Table Grid'

        # Заголовки столбцов
        table.cell(0, 0).text = 'Сдал в ремонт:'
        table.cell(0, 1).text = 'Принял в ремонт:'

        # Подписи
        table.cell(1, 0).text = f'____________________\n{client.full_name if client else "Клиент"}'
        table.cell(1, 1).text = '____________________\nМастер'

        # Выравнивание по центру
        for row in table.rows:
            for cell in row.cells:
                cell.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER

        doc.add_paragraph()
        doc.add_paragraph(f"Дата: {datetime.now().strftime('%d.%m.%Y')}")

        doc.save(temp_file.name)
        print(f"✅ DOCX документ создан: {temp_file.name}")
        return temp_file.name

    except Exception as e:
        print(f"❌ Ошибка при создании DOCX: {str(e)}")
        raise Exception(f"Ошибка создания DOCX документа: {str(e)}")


def _create_acceptance_act_pdf(order, device, client):
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.pdf')

    # Создаем кастомные стили с правильным шрифтом
    styles = getSampleStyleSheet()

    # Создаем стили с поддержкой кириллицы
    title_style = ParagraphStyle(
        'CustomTitle',
        parent=styles['Heading1'],
        fontName=FONT_NAME,
        fontSize=16,
        spaceAfter=30,
        alignment=1
    )

    heading_style = ParagraphStyle(
        'CustomHeading',
        parent=styles['Heading2'],
        fontName=FONT_NAME,
        spaceAfter=12
    )

    normal_style = ParagraphStyle(
        'CustomNormal',
        parent=styles['Normal'],
        fontName=FONT_NAME,
        fontSize=10
    )

    doc = SimpleDocTemplate(temp_file.name, pagesize=A4)
    story = []

    # Заголовок
    story.append(Paragraph('АКТ ПРИЕМА-ПЕРЕДАЧИ ОБОРУДОВАНИЯ В РЕМОНТ', title_style))
    story.append(Paragraph(f"Дата составления: {datetime.now().strftime('%d.%m.%Y')}", normal_style))
    story.append(Paragraph(f"Номер заказа: {order.order_number}", normal_style))
    story.append(Spacer(1, 20))

    # Информация о клиенте
    story.append(Paragraph('Информация о клиенте:', heading_style))
    story.append(Paragraph(f"ФИО: {client.full_name if client else 'Не указан'}", normal_style))
    story.append(Paragraph(f"Телефон: {client.phone if client else 'Не указан'}", normal_style))
    if client and client.email:
        story.append(Paragraph(f"Email: {client.email}", normal_style))
    if client and client.company_name:
        story.append(Paragraph(f"Компания: {client.company_name}", normal_style))
    story.append(Spacer(1, 12))

    # Информация об оборудовании
    story.append(Paragraph('Информация об оборудовании:', heading_style))
    story.append(Paragraph(f"Тип устройства: {device.device_type if device else 'Не указан'}", normal_style))
    story.append(Paragraph(f"Производитель: {device.brand if device else 'Не указан'}", normal_style))
    story.append(Paragraph(f"Модель: {device.model if device else 'Не указан'}", normal_style))
    if device and device.serial_number:
        story.append(Paragraph(f"Серийный номер: {device.serial_number}", normal_style))
    story.append(
        Paragraph(f"Описание проблемы: {device.problem_description if device else 'Не указана'}", normal_style))
    if device and device.accessories:
        story.append(Paragraph(f"Комплектация: {device.accessories}", normal_style))
    story.append(Spacer(1, 12))

    # Условия ремонта
    story.append(Paragraph('Условия ремонта:', heading_style))
    story.append(Paragraph(f"Предварительная диагностика: {order.diagnosis or 'Не проведена'}", normal_style))
    if order.estimated_cost:
        story.append(Paragraph(f"Предварительная стоимость ремонта: {order.estimated_cost} руб.", normal_style))
    story.append(Paragraph(f"Приоритет: {_get_priority_text(order.priority)}", normal_style))
    story.append(Spacer(1, 30))

    # Подписи
    data = [
        ['Сдал в ремонт:', 'Принял в ремонт:'],
        [f'____________________\n{client.full_name if client else "Клиент"}', '____________________\nМастер']
    ]
    table = Table(data, colWidths=[doc.width / 2.0] * 2)
    table.setStyle(TableStyle([
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('FONTNAME', (0, 0), (-1, -1), FONT_NAME),
        ('FONTSIZE', (0, 0), (-1, -1), 10),
        ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
        ('TOPPADDING', (0, 1), (-1, -1), 20),
    ]))
    story.append(table)

    doc.build(story)
    return temp_file.name


def _create_orders_list_xlsx(orders, db):
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.xlsx')
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Список заказов"

    # Заголовки
    headers = ['№ заказа', 'Дата создания', 'Статус', 'Приоритет', 'Клиент', 'Устройство', 'Проблема', 'Стоимость']
    for col, header in enumerate(headers, 1):
        cell = ws.cell(row=1, column=col, value=header)
        cell.font = Font(bold=True)
        cell.alignment = Alignment(horizontal='center', vertical='center')

    # Данные
    for row, order in enumerate(orders, 2):
        device = db.query(database_models.Device).filter(database_models.Device.id == order.device_id).first()
        client = db.query(database_models.Client).filter(
            database_models.Client.id == device.client_id).first() if device else None

        ws.cell(row=row, column=1, value=order.order_number).alignment = Alignment(horizontal='center')
        ws.cell(row=row, column=2, value=order.created_at.strftime('%d.%m.%Y')).alignment = Alignment(
            horizontal='center')
        ws.cell(row=row, column=3, value=_get_status_text(order.status)).alignment = Alignment(horizontal='center')
        ws.cell(row=row, column=4, value=_get_priority_text(order.priority)).alignment = Alignment(horizontal='center')
        ws.cell(row=row, column=5, value=client.full_name if client else 'Неизвестно')
        ws.cell(row=row, column=6, value=f"{device.brand} {device.model}" if device else 'Неизвестно')
        ws.cell(row=row, column=7, value=device.problem_description if device else '')
        cost_cell = ws.cell(row=row, column=8, value=order.final_cost or order.estimated_cost or 0)
        cost_cell.alignment = Alignment(horizontal='right')

    # Автоширина колонок
    for column in ws.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            if cell.value:
                max_length = max(max_length, len(str(cell.value)))
        adjusted_width = (max_length + 2)
        ws.column_dimensions[column_letter].width = adjusted_width

    wb.save(temp_file.name)
    return temp_file.name


def _create_orders_list_pdf(orders, db):
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.pdf')

    # Создаем кастомные стили
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        'CustomTitle',
        parent=styles['Heading1'],
        fontName=FONT_NAME,
        fontSize=14,
        spaceAfter=20,
        alignment=1
    )

    normal_style = ParagraphStyle(
        'CustomNormal',
        parent=styles['Normal'],
        fontName=FONT_NAME,
        fontSize=8
    )

    doc = SimpleDocTemplate(temp_file.name, pagesize=A4)
    story = []

    story.append(Paragraph('СПИСОК ЗАКАЗОВ НА РЕМОНТ', title_style))
    story.append(Paragraph(f"Дата формирования: {datetime.now().strftime('%d.%m.%Y %H:%M')}", normal_style))
    story.append(Spacer(1, 20))

    # Таблица с заказами
    data = [['№ заказа', 'Дата', 'Статус', 'Клиент', 'Устройство', 'Стоимость']]

    for order in orders:
        device = db.query(database_models.Device).filter(database_models.Device.id == order.device_id).first()
        client = db.query(database_models.Client).filter(
            database_models.Client.id == device.client_id).first() if device else None

        data.append([
            order.order_number,
            order.created_at.strftime('%d.%m.%Y'),
            _get_status_text(order.status),
            client.full_name if client else 'Неизвестно',
            f"{device.brand} {device.model}" if device else 'Неизвестно',
            str(order.final_cost or order.estimated_cost or 0) + ' руб.'
        ])

    table = Table(data)
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.grey),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('FONTNAME', (0, 0), (-1, -1), FONT_NAME),
        ('FONTSIZE', (0, 0), (-1, 0), 10),
        ('FONTSIZE', (0, 1), (-1, -1), 8),
        ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
        ('BACKGROUND', (0, 1), (-1, -1), colors.beige),
        ('GRID', (0, 0), (-1, -1), 1, colors.black)
    ]))
    story.append(table)

    doc.build(story)
    return temp_file.name


def _create_certificate_pdf():
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.pdf')

    # Создаем кастомные стили
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        'CertificateTitle',
        parent=styles['Heading1'],
        fontName=FONT_NAME,
        fontSize=18,
        textColor=colors.darkblue,
        spaceAfter=40,
        alignment=1
    )

    heading_style = ParagraphStyle(
        'CertificateHeading',
        parent=styles['Heading2'],
        fontName=FONT_NAME,
        fontSize=14,
        spaceAfter=20,
        alignment=1
    )

    normal_style = ParagraphStyle(
        'CertificateNormal',
        parent=styles['Normal'],
        fontName=FONT_NAME,
        fontSize=12,
        spaceAfter=12
    )

    doc = SimpleDocTemplate(temp_file.name, pagesize=A4)
    story = []

    # Заголовок сертификата
    story.append(Paragraph('СЕРТИФИКАТ КВАЛИФИКАЦИИ', title_style))

    # Основной текст
    story.append(Paragraph('Настоящим сертификатом удостоверяется, что', normal_style))
    story.append(Spacer(1, 10))

    story.append(Paragraph('РЕМОНТНАЯ МАСТЕРСКАЯ "TECH SERVICE"', heading_style))
    story.append(Spacer(1, 20))

    story.append(Paragraph('имеет право осуществлять следующие виды ремонтных работ:', normal_style))
    story.append(Spacer(1, 15))

    services = [
        "• Ремонт мобильных телефонов и планшетов",
        "• Ремонт ноутбуков и компьютеров",
        "• Замена дисплеев и тачскринов",
        "• Ремонт материнских плат",
        "• Восстановление после попадания жидкости",
        "• Замена аккумуляторов",
        "• Программный ремонт и восстановление данных"
    ]

    for service in services:
        story.append(Paragraph(service, normal_style))

    story.append(Spacer(1, 30))
    story.append(Paragraph('Сертификат действителен до: 31.12.2026', normal_style))
    story.append(Spacer(1, 40))

    # Подпись
    story.append(Paragraph('Директор:', normal_style))
    story.append(Paragraph('____________________', normal_style))
    story.append(Paragraph('Иванов А.С.', normal_style))

    story.append(Spacer(1, 20))
    story.append(Paragraph(f'Дата выдачи: {datetime.now().strftime("%d.%m.%Y")}', normal_style))

    doc.build(story)
    return temp_file.name


def _get_status_text(status):
    status_map = {
        'new': 'Новый',
        'in_progress': 'В работе',
        'completed': 'Завершен',
        'cancelled': 'Отменен'
    }
    return status_map.get(status, status)


def _get_priority_text(priority):
    priority_map = {
        'low': 'Низкий',
        'medium': 'Средний',
        'high': 'Высокий',
        'urgent': 'Срочный'
    }
    return priority_map.get(priority, priority)


async def generate_waybill(db: Session, request_id: int, format: str):
    req = db.query(database_models.PurchaseRequest).filter(database_models.PurchaseRequest.id == request_id).first()
    supplier = db.query(
        database_models.Supplier).first()  # Для упрощения берем первого попавшегося, так как связь в БД не делали
    tech = db.query(database_models.User).filter(database_models.User.id == req.technician_id).first()

    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix='.pdf')
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle('Title', parent=styles['Heading1'], fontName=FONT_NAME, fontSize=16, alignment=1)
    normal_style = ParagraphStyle('Normal', parent=styles['Normal'], fontName=FONT_NAME, fontSize=12)

    doc = SimpleDocTemplate(temp_file.name, pagesize=A4)
    story = []

    story.append(Paragraph(f'НАКЛАДНАЯ НА ЗАКУПКУ №{req.id}-PR', title_style))
    story.append(Spacer(1, 20))
    story.append(Paragraph(f"<b>Дата формирования:</b> {datetime.now().strftime('%d.%m.%Y')}", normal_style))
    story.append(Paragraph(f"<b>Поставщик:</b> {supplier.name if supplier else 'Выбранный поставщик'}", normal_style))
    story.append(Paragraph(f"<b>Заказчик (Мастер):</b> {tech.full_name or tech.username}", normal_style))
    story.append(Spacer(1, 20))

    data = [['Тип устройства', 'Наименование запчасти', 'Кол-во']]
    data.append([req.device_type, req.part_name, f"{req.quantity} шт."])

    table = Table(data, colWidths=[doc.width / 3.0] * 3)
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.lightgrey),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('FONTNAME', (0, 0), (-1, -1), FONT_NAME),
        ('FONTSIZE', (0, 0), (-1, -1), 12),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 10),
        ('GRID', (0, 0), (-1, -1), 1, colors.black)
    ]))

    story.append(table)
    story.append(Spacer(1, 40))
    story.append(Paragraph("Подпись кладовщика: ____________________", normal_style))

    doc.build(story)
    return temp_file.name