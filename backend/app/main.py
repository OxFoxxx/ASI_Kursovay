from fastapi import FastAPI, Depends, HTTPException, Query, Form, File, UploadFile, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles # <-- ДОБАВИТЬ
from fastapi.responses import FileResponse, HTMLResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc, func
from typing import List, Optional
from . import crud, models, database_models, export_utils
from .email_utils import send_order_completed_email
from .database import get_db, engine
import os
import shutil
import uuid
from passlib.context import CryptContext
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

# Создание таблиц при запуске
database_models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="Repair Management System API")

app.mount("/static", StaticFiles(directory="static"), name="static")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def verify_password(plain_password, hashed_password):
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except:
        # Fallback: Если пароль в базе лежит в открытом виде
        return plain_password == hashed_password


# --- ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ---

def notify_admin_on_status_change(db: Session, order: database_models.RepairOrder, old_status: str, new_status: str,
                                  modifier_name: str):
    if old_status == new_status:
        return
    admins = db.query(database_models.User).filter(
        database_models.User.role.in_(['admin', 'администратор', 'Admin'])
    ).all()
    if not admins:
        return
    status_map = {'new': 'Новый', 'in_progress': 'В работе', 'completed': 'Завершен', 'cancelled': 'Отменен'}
    msg_text = f"Мастер {modifier_name} изменил статус заказа #{order.order_number} с «{status_map.get(old_status, old_status)}» на «{status_map.get(new_status, new_status)}»."
    for admin in admins:
        notification = database_models.Notification(user_id=admin.id, message=msg_text)
        db.add(notification)
    db.commit()


def get_sort_field(sort_by: str):
    sort_fields = {
        "created_at": database_models.RepairOrder.created_at,
        "updated_at": database_models.RepairOrder.updated_at,
        "status": database_models.RepairOrder.status,
        "priority": database_models.RepairOrder.priority,
        "estimated_cost": database_models.RepairOrder.estimated_cost,
        "order_number": database_models.RepairOrder.order_number
    }
    return sort_fields.get(sort_by, database_models.RepairOrder.created_at)


# --- АВТОРИЗАЦИЯ ---

@app.post("/auth/login")
def login(credentials: models.LoginRequest, db: Session = Depends(get_db)):
    user = db.query(database_models.User).filter(database_models.User.username == credentials.username).first()
    if not user or not verify_password(credentials.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")
    return {
        "message": "Успешный вход",
        "user": {
            "id": user.id,
            "username": user.username,
            "role": user.role,
            "full_name": user.full_name
        }
    }


@app.get("/", response_class=FileResponse)
async def read_index():
    # Путь к файлу теперь тоже правильный
    return FileResponse("static/index.html")


# --- КЛИЕНТЫ ---

@app.post("/clients/", response_model=models.Client)
def create_client(client: models.ClientCreate, db: Session = Depends(get_db)):
    return crud.create_client(db=db, client=client)


@app.get("/clients/", response_model=List[models.Client])
def read_clients(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    return crud.get_clients(db, skip=skip, limit=limit)


@app.get("/clients/{client_id}/full")
def read_client_full(client_id: int, db: Session = Depends(get_db)):
    client = db.query(database_models.Client).filter(database_models.Client.id == client_id).first()
    if not client: raise HTTPException(status_code=404, detail="Client not found")
    devices = db.query(database_models.Device).filter(database_models.Device.client_id == client_id).all()
    return {"client": client, "devices": devices}


@app.get("/clients/{client_id}", response_model=models.Client)
def read_client(client_id: int, db: Session = Depends(get_db)):
    client = crud.get_client(db, client_id=client_id)
    if client is None: raise HTTPException(status_code=404, detail="Client not found")
    return client


@app.put("/clients/{client_id}", response_model=models.Client)
def update_client(client_id: int, client_update: models.ClientUpdate, db: Session = Depends(get_db)):
    return crud.update_client(db, client_id, client_update)


@app.delete("/clients/{client_id}")
def delete_client(client_id: int, db: Session = Depends(get_db)):
    if not crud.delete_client(db, client_id=client_id):
        raise HTTPException(status_code=404, detail="Client not found")
    return {"message": "Client deleted"}


# --- УСТРОЙСТВА ---

@app.post("/devices/", response_model=models.Device)
def create_device(
        db: Session = Depends(get_db),
        client_id: int = Form(...),
        device_type: str = Form(...),
        brand: str = Form(...),
        model: str = Form(...),
        problem_description: str = Form(...),
        serial_number: Optional[str] = Form(None),
        accessories: Optional[str] = Form(None),
        file: Optional[UploadFile] = File(None)
):
    image_url_path = None
    if file:
        # ВАЖНО: Автоматически создаем папку, если её нет!
        os.makedirs("static/images", exist_ok=True)

        file_extension = os.path.splitext(file.filename)[1]
        unique_filename = f"{uuid.uuid4()}{file_extension}"

        # Убрали ../ из пути сохранения файла
        file_path = f"static/images/{unique_filename}"

        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        # Путь для базы данных (с ведущим слэшем для правильного отображения на фронте)
        image_url_path = f"/static/images/{unique_filename}"

    device_data = models.DeviceCreate(
        client_id=client_id,
        device_type=device_type,
        brand=brand,
        model=model,
        serial_number=serial_number,
        problem_description=problem_description,
        accessories=accessories,
        image_url=image_url_path
    )

    return crud.create_device(db=db, device=device_data)


@app.get("/devices/", response_model=List[models.Device])
def read_devices(skip: int = 0, limit: int = 100, hide_completed: bool = Query(False), db: Session = Depends(get_db)):
    devices = db.query(database_models.Device).all()
    if not hide_completed: return devices[skip: skip + limit]
    active_devices = []
    for device in devices:
        last_order = db.query(database_models.RepairOrder).filter(
            database_models.RepairOrder.device_id == device.id).order_by(
            database_models.RepairOrder.created_at.desc()).first()
        if not last_order or last_order.status != 'completed': active_devices.append(device)
    return active_devices[skip: skip + limit]


@app.get("/devices/{device_id}/full")
def read_device_full(device_id: int, db: Session = Depends(get_db)):
    device = db.query(database_models.Device).filter(database_models.Device.id == device_id).first()
    if not device: raise HTTPException(status_code=404, detail="Device not found")
    orders = db.query(database_models.RepairOrder).filter(database_models.RepairOrder.device_id == device_id).all()
    client = db.query(database_models.Client).filter(database_models.Client.id == device.client_id).first()
    return {"device": device, "client": client, "orders": orders}


@app.get("/devices/{device_id}", response_model=models.Device)
def read_device(device_id: int, db: Session = Depends(get_db)):
    device = crud.get_device(db, device_id=device_id)
    if not device:
        raise HTTPException(status_code=404, detail="Устройство не найдено")
    return device


@app.put("/devices/{device_id}", response_model=models.Device)
def update_device(
        device_id: int,
        db: Session = Depends(get_db),
        device_type: str = Form(...),
        brand: str = Form(...),
        model: str = Form(...),
        problem_description: str = Form(...),
        serial_number: Optional[str] = Form(None),
        accessories: Optional[str] = Form(None),
        file: Optional[UploadFile] = File(None)
):
    # Получаем текущее устройство из БД
    db_device = crud.get_device(db, device_id)
    if not db_device:
        raise HTTPException(status_code=404, detail="Device not found")

    # По умолчанию оставляем старую картинку
    image_url_path = db_device.image_url

    # Если загрузили новую картинку — сохраняем её
    if file:
        os.makedirs("static/images", exist_ok=True)
        file_extension = os.path.splitext(file.filename)[1]
        unique_filename = f"{uuid.uuid4()}{file_extension}"
        file_path = f"static/images/{unique_filename}"

        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        image_url_path = f"/static/images/{unique_filename}"

    # Собираем данные для обновления
    update_data = models.DeviceUpdate(
        device_type=device_type,
        brand=brand,
        model=model,
        serial_number=serial_number,
        problem_description=problem_description,
        accessories=accessories,
        image_url=image_url_path
    )

    return crud.update_device(db, device_id, update_data)


# --- ЗАКАЗЫ (ВАЖНО: Порядок эндпоинтов!) ---

@app.get("/repair-orders/options")
def get_order_options(db: Session = Depends(get_db)):
    """Этот эндпоинт ДОЛЖЕН быть выше /{order_id}, чтобы избежать ошибки 422"""
    statuses = db.query(database_models.RepairOrder.status).distinct().all()
    priorities = db.query(database_models.RepairOrder.priority).distinct().all()
    return {
        "statuses": [s[0] for s in statuses if s[0]],
        "priorities": [p[0] for p in priorities if p[0]]
    }


@app.get("/services/", response_model=List[models.ServiceModel])
def get_services(db: Session = Depends(get_db)):
    return db.query(database_models.ServiceCatalog).all()


@app.post("/services/", response_model=models.ServiceModel)
def create_service(service: models.ServiceCreate, db: Session = Depends(get_db)):
    db_service = database_models.ServiceCatalog(**service.dict())
    db.add(db_service)
    db.commit()
    db.refresh(db_service)
    return db_service


@app.get("/repair-orders/", response_model=List[models.RepairOrder])
def read_repair_orders(
        skip: int = 0, limit: int = 100,
        sort_by: str = Query("created_at"), sort_order: str = Query("desc"),
        status: Optional[str] = None, exclude_status: Optional[str] = None, priority: Optional[str] = None,
        technician_id: Optional[int] = None,  # <--- ДОБАВИЛИ ФИЛЬТР
        db: Session = Depends(get_db)
):
    query = db.query(database_models.RepairOrder)
    if status: query = query.filter(database_models.RepairOrder.status == status)
    if exclude_status: query = query.filter(~database_models.RepairOrder.status.in_(exclude_status.split(',')))
    if priority: query = query.filter(database_models.RepairOrder.priority == priority)
    if technician_id: query = query.filter(
        database_models.RepairOrder.technician_id == technician_id)  # <--- ДОБАВИЛИ ФИЛЬТР

    sort_field = get_sort_field(sort_by)
    query = query.order_by(asc(sort_field)) if sort_order == "asc" else query.order_by(desc(sort_field))
    return query.offset(skip).limit(limit).all()


@app.get("/repair-orders/{order_id}/full")
def read_repair_order_full(order_id: int, db: Session = Depends(get_db)):
    order = db.query(database_models.RepairOrder).filter(database_models.RepairOrder.id == order_id).first()
    if not order: raise HTTPException(status_code=404, detail="Order not found")
    device = db.query(database_models.Device).filter(database_models.Device.id == order.device_id).first()
    client = db.query(database_models.Client).filter(
        database_models.Client.id == device.client_id).first() if device else None
    return {"order": order, "device": device, "client": client}


@app.get("/repair-orders/{order_id}", response_model=models.RepairOrder)
def read_repair_order(order_id: int, db: Session = Depends(get_db)):
    order = crud.get_repair_order(db, order_id=order_id)
    if not order: raise HTTPException(status_code=404, detail="Order not found")
    return order


@app.post("/repair-orders/", response_model=models.RepairOrder)
def create_repair_order(order: models.RepairOrderCreate, db: Session = Depends(get_db)):
    from .crud import generate_order_number

    service = db.query(database_models.ServiceCatalog).filter(
        database_models.ServiceCatalog.id == order.service_id).first()
    if not service:
        raise HTTPException(status_code=404, detail="Service not found")

    order_data = order.dict()

    # Определяем цену: если ввели кастомную - берем ее, иначе берем из прайса
    actual_price = order_data.pop("custom_price", None)  # Извлекаем и удаляем из словаря
    if actual_price is None:
        actual_price = service.price

    order_data["order_number"] = generate_order_number()
    order_data["base_price"] = actual_price
    order_data["estimated_cost"] = actual_price

    db_order = database_models.RepairOrder(**order_data)
    db.add(db_order)
    db.commit()
    db.refresh(db_order)
    return db_order


@app.put("/repair-orders/{order_id}", response_model=models.RepairOrder)
def update_repair_order(
        order_id: int,
        order_update: models.RepairOrderUpdate,
        background_tasks: BackgroundTasks,  # <--- ДОБАВЛЕНО СЮДА
        db: Session = Depends(get_db)
):
    current_order = crud.get_repair_order(db, order_id=order_id)
    if not current_order: raise HTTPException(status_code=404, detail="Order not found")

    old_status = current_order.status
    updated_order = crud.update_repair_order(db, order_id=order_id, order_update=order_update)

    if order_update.status and old_status != order_update.status:
        notify_admin_on_status_change(db, updated_order, old_status, order_update.status,
                                      order_update.modifier_name or "Мастер")

        # --- Email-уведомление клиенту при завершении заказа ---
        if order_update.status == "completed":
            device = db.query(database_models.Device).filter(
                database_models.Device.id == updated_order.device_id
            ).first()

            if device:
                client = db.query(database_models.Client).filter(
                    database_models.Client.id == device.client_id
                ).first()

                if client and client.email:
                    # ИСПОЛЬЗУЕМ ФОНОВУЮ ЗАДАЧУ!
                    background_tasks.add_task(
                        send_order_completed_email,
                        client_email=client.email,
                        client_name=client.full_name,
                        order_number=updated_order.order_number,
                        device_brand=device.brand,
                        device_model=device.model,
                        final_cost=updated_order.final_cost or updated_order.estimated_cost
                    )

    return updated_order

@app.delete("/repair-orders/{order_id}")
def delete_repair_order(order_id: int, db: Session = Depends(get_db)):
    if not crud.delete_repair_order(db, order_id=order_id):
        raise HTTPException(status_code=404, detail="Order not found")
    return {"message": "Order deleted"}


# --- ЗАПЧАСТИ (НОВЫЙ БЛОК) ---

@app.get("/parts/", response_model=List[models.RepairPart])
def read_parts(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    """Эндпоинт для получения списка запчастей из БД"""
    return db.query(database_models.RepairPart).offset(skip).limit(limit).all()


@app.post("/parts/", response_model=models.RepairPart)
def create_part(part: models.RepairPartCreate, db: Session = Depends(get_db)):
    """Эндпоинт для добавления новой запчасти"""
    db_part = database_models.RepairPart(**part.dict())
    db.add(db_part)
    db.commit()
    db.refresh(db_part)
    return db_part


@app.delete("/parts/{part_id}")
def delete_part(part_id: int, db: Session = Depends(get_db)):
    """Эндпоинт для удаления запчасти"""
    db_part = db.query(database_models.RepairPart).filter(database_models.RepairPart.id == part_id).first()
    if not db_part: raise HTTPException(status_code=404, detail="Part not found")
    db.delete(db_part)
    db.commit()
    return {"message": "Part deleted successfully"}


# --- УВЕДОМЛЕНИЯ ---

@app.get("/notifications/{user_id}")
def get_user_notifications(user_id: int, db: Session = Depends(get_db)):
    return db.query(database_models.Notification).filter(
        database_models.Notification.user_id == user_id,
        database_models.Notification.is_read == False
    ).order_by(database_models.Notification.created_at.desc()).all()


@app.put("/notifications/{notif_id}/read")
def mark_notification_read(notif_id: int, db: Session = Depends(get_db)):
    notif = db.query(database_models.Notification).filter(database_models.Notification.id == notif_id).first()
    if notif:
        notif.is_read = True
        db.commit()
    return {"status": "ok"}


# --- ЗАЯВКИ НА ЗАКУП И ПОСТАВЩИКИ (КЛАДОВЩИК) ---

@app.get("/purchase-requests/", response_model=List[models.PurchaseRequest])
def read_purchase_requests(status: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(database_models.PurchaseRequest, database_models.User.full_name, database_models.User.username) \
        .join(database_models.User, database_models.PurchaseRequest.technician_id == database_models.User.id)
    if status:
        query = query.filter(database_models.PurchaseRequest.status == status)

    results = query.order_by(desc(database_models.PurchaseRequest.created_at)).all()

    # Собираем ответ с именем мастера
    response = []
    for req, full_name, username in results:
        req_dict = req.__dict__.copy()
        req_dict["technician_name"] = full_name or username
        response.append(req_dict)
    return response


@app.post("/purchase-requests/", response_model=models.PurchaseRequest)
def create_purchase_request(request: models.PurchaseRequestCreate, db: Session = Depends(get_db)):
    db_req = database_models.PurchaseRequest(**request.dict())
    db.add(db_req)
    db.commit()
    db.refresh(db_req)
    return db_req


@app.put("/purchase-requests/{req_id}", response_model=models.PurchaseRequest)
def update_purchase_request(req_id: int, req_update: models.PurchaseRequestUpdate, db: Session = Depends(get_db)):
    db_req = db.query(database_models.PurchaseRequest).filter(database_models.PurchaseRequest.id == req_id).first()
    if not db_req:
        raise HTTPException(status_code=404, detail="Request not found")
    db_req.status = req_update.status
    db.commit()
    db.refresh(db_req)
    return db_req


@app.get("/suppliers/", response_model=List[models.Supplier])
def read_suppliers(db: Session = Depends(get_db)):
    return db.query(database_models.Supplier).all()


# --- СТАТИСТИКА И ЭКСПОРТ ---

@app.get("/stats/dashboard")
def get_dashboard_stats(db: Session = Depends(get_db)):
    return {
        "total_orders": db.query(database_models.RepairOrder).count(),
        "in_progress": db.query(database_models.RepairOrder).filter(
            database_models.RepairOrder.status == "in_progress").count(),
        "completed": db.query(database_models.RepairOrder).filter(
            database_models.RepairOrder.status == "completed").count(),
        "new_orders": db.query(database_models.RepairOrder).filter(database_models.RepairOrder.status == "new").count()
    }


@app.post("/export/")
async def export_document(export_request: models.ExportRequest, db: Session = Depends(get_db)):
    try:
        if export_request.document_type == "acceptance_act" and export_request.order_id:
            file_path = await export_utils.generate_acceptance_act(db, export_request.order_id, export_request.format)
        elif export_request.document_type == "orders_list":
            file_path = await export_utils.generate_orders_list(db, export_request.format)
        elif export_request.document_type == "certificate":
            file_path = await export_utils.generate_certificate(export_request.format)
        elif export_request.document_type == "waybill":
            file_path = await export_utils.generate_waybill(db, export_request.order_id, export_request.format)
        else:
            raise HTTPException(status_code=400, detail="Invalid document type")
        return FileResponse(file_path, filename=os.path.basename(file_path), media_type='application/octet-stream')
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class NotificationCreate(BaseModel):
    user_id: int
    message: str


@app.post("/notifications/")
def create_notification(notif: NotificationCreate, db: Session = Depends(get_db)):
    db_notif = database_models.Notification(user_id=notif.user_id, message=notif.message)
    db.add(db_notif)
    db.commit()
    return {"status": "ok"}


@app.get("/users/technicians")
def get_technicians(db: Session = Depends(get_db)):
    # Используем func.lower для поиска без учета регистра
    return db.query(database_models.User).filter(
        func.lower(database_models.User.role).in_(['technician', 'мастер', 'master'])
    ).all()


@app.post("/repair-orders/{order_id}/parts", response_model=models.OrderPartResponse)
def add_part_to_order(order_id: int, item: models.OrderPartCreate, db: Session = Depends(get_db)):
    order = db.query(database_models.RepairOrder).filter(database_models.RepairOrder.id == order_id).first()
    part = db.query(database_models.RepairPart).filter(database_models.RepairPart.id == item.part_id).first()

    if not order: raise HTTPException(status_code=404, detail="Заказ не найден")
    if not part: raise HTTPException(status_code=404, detail="Запчасть не найдена")
    if part.quantity < item.quantity:
        raise HTTPException(status_code=400, detail="Недостаточно запчастей на складе")

    # Списываем со склада
    part.quantity -= item.quantity

    if part.quantity == 0:
        storekeepers = db.query(database_models.User).filter(
            database_models.User.role.in_(['storekeeper', 'кладовщик'])
        ).all()
        for sk in storekeepers:
            notif = database_models.Notification(
                user_id=sk.id,
                message=f"⚠️ Внимание! На складе полностью закончилась запчасть: {part.part_name} (Категория: {part.category})."
            )
            db.add(notif)

    # Прибавляем к стоимости заказа
    added_cost = float(part.unit_cost) * item.quantity
    order.estimated_cost = float(order.estimated_cost or 0) + added_cost
    if order.final_cost is not None:
        order.final_cost = float(order.final_cost) + added_cost

    # Создаем запись в связующей таблице
    order_part = database_models.OrderPart(
        order_id=order_id,
        part_id=part.id,
        quantity=item.quantity,
        unit_cost=part.unit_cost
    )
    db.add(order_part)
    db.commit()
    db.refresh(order_part)

    return {**order_part.__dict__, "part_name": part.part_name}


@app.get("/repair-orders/{order_id}/parts", response_model=List[models.OrderPartResponse])
def get_order_parts(order_id: int, db: Session = Depends(get_db)):
    parts = db.query(database_models.OrderPart, database_models.RepairPart.part_name) \
        .join(database_models.RepairPart, database_models.OrderPart.part_id == database_models.RepairPart.id) \
        .filter(database_models.OrderPart.order_id == order_id).all()

    result = []
    for op, part_name in parts:
        op_dict = op.__dict__.copy()
        op_dict["part_name"] = part_name
        result.append(op_dict)
    return result


@app.delete("/repair-orders/{order_id}/parts/{order_part_id}")
def return_part_to_warehouse(order_id: int, order_part_id: int, db: Session = Depends(get_db)):
    order_part = db.query(database_models.OrderPart).filter(database_models.OrderPart.id == order_part_id).first()
    if not order_part: raise HTTPException(status_code=404, detail="Деталь в заказе не найдена")

    order = db.query(database_models.RepairOrder).filter(database_models.RepairOrder.id == order_id).first()
    part = db.query(database_models.RepairPart).filter(database_models.RepairPart.id == order_part.part_id).first()

    # Возвращаем на склад (если запчасть не была удалена из базы совсем)
    if part:
        part.quantity += order_part.quantity

    # Вычитаем из стоимости заказа
    subtracted_cost = float(order_part.unit_cost) * order_part.quantity
    if order and order.estimated_cost is not None:
        order.estimated_cost = max(0.0, float(order.estimated_cost) - subtracted_cost)
    if order and order.final_cost is not None:
        order.final_cost = max(0.0, float(order.final_cost) - subtracted_cost)

    db.delete(order_part)
    db.commit()
    return {"message": "Запчасть возвращена на склад, стоимость пересчитана"}


# --- ДОПОЛНЕНИЯ ДЛЯ СКЛАДА И ПОСТАВЩИКОВ ---

@app.put("/parts/{part_id}", response_model=models.RepairPart)
def update_part(part_id: int, part_update: models.RepairPartCreate, db: Session = Depends(get_db)):
    db_part = db.query(database_models.RepairPart).filter(database_models.RepairPart.id == part_id).first()
    if not db_part:
        raise HTTPException(status_code=404, detail="Part not found")

    for key, value in part_update.dict().items():
        setattr(db_part, key, value)

    db.commit()
    db.refresh(db_part)
    return db_part


@app.post("/suppliers/", response_model=models.Supplier)
def create_supplier(supplier: models.SupplierBase, db: Session = Depends(get_db)):
    db_supplier = database_models.Supplier(**supplier.dict())
    db.add(db_supplier)
    db.commit()
    db.refresh(db_supplier)
    return db_supplier


@app.get("/stats/analytics")
def get_analytics(db: Session = Depends(get_db)):
    total_revenue = db.query(func.sum(database_models.RepairOrder.estimated_cost)).filter(
        database_models.RepairOrder.status == 'completed'
    ).scalar() or 0

    orders_count = db.query(database_models.RepairOrder).count()
    completed_count = db.query(database_models.RepairOrder).filter(
        database_models.RepairOrder.status == 'completed').count()

    return {
        "total_revenue": total_revenue,
        "total_orders": orders_count,
        "completed_orders": completed_count,
        "conversion_rate": round((completed_count / orders_count * 100) if orders_count > 0 else 0, 2)
    }