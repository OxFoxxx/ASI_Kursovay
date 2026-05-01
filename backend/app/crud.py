from sqlalchemy.orm import Session
from . import models, database_models
import random
import string


def generate_order_number():
    return f"RO{''.join(random.choices(string.digits, k=6))}"


def create_client(db: Session, client: models.ClientCreate):
    db_client = database_models.Client(**client.dict())
    db.add(db_client)
    db.commit()
    db.refresh(db_client)
    return db_client


def get_clients(db: Session, skip: int = 0, limit: int = 100):
    return db.query(database_models.Client).offset(skip).limit(limit).all()


def get_client(db: Session, client_id: int):
    return db.query(database_models.Client).filter(database_models.Client.id == client_id).first()


def delete_client(db: Session, client_id: int):
    db_client = db.query(database_models.Client).filter(database_models.Client.id == client_id).first()
    if db_client:
        db.delete(db_client)
        db.commit()
        return True
    return False


def create_device(db: Session, device: models.DeviceCreate):
    db_device = database_models.Device(**device.dict())
    db.add(db_device)
    db.commit()
    db.refresh(db_device)
    return db_device


def get_devices(db: Session, skip: int = 0, limit: int = 100):
    return db.query(database_models.Device).offset(skip).limit(limit).all()


def get_device(db: Session, device_id: int):
    return db.query(database_models.Device).filter(database_models.Device.id == device_id).first()


def delete_device(db: Session, device_id: int):
    db_device = db.query(database_models.Device).filter(database_models.Device.id == device_id).first()
    if db_device:
        db.delete(db_device)
        db.commit()
        return True
    return False


def create_repair_order(db: Session, order: models.RepairOrderCreate):
    order_data = order.dict()
    order_data["order_number"] = generate_order_number()

    db_order = database_models.RepairOrder(**order_data)
    db.add(db_order)
    db.commit()
    db.refresh(db_order)
    return db_order


def get_repair_orders(db: Session, skip: int = 0, limit: int = 100):
    return db.query(database_models.RepairOrder).offset(skip).limit(limit).all()


def get_repair_order(db: Session, order_id: int):
    return db.query(database_models.RepairOrder).filter(database_models.RepairOrder.id == order_id).first()


def update_repair_order(db: Session, order_id: int, order_update: models.RepairOrderUpdate):
    db_order = db.query(database_models.RepairOrder).filter(database_models.RepairOrder.id == order_id).first()
    if db_order:
        update_data = order_update.dict(exclude_unset=True)
        for key, value in update_data.items():
            # Записываем только те поля, которые реально существуют в таблице!
            if hasattr(db_order, key):
                setattr(db_order, key, value)
        db.commit()
        db.refresh(db_order)
    return db_order


def delete_repair_order(db: Session, order_id: int):
    db_order = db.query(database_models.RepairOrder).filter(database_models.RepairOrder.id == order_id).first()
    if db_order:
        db.delete(db_order)
        db.commit()
        return True
    return False


def update_client(db: Session, client_id: int, client_update: models.ClientUpdate):
    db_client = db.query(database_models.Client).filter(database_models.Client.id == client_id).first()
    if db_client:
        update_data = client_update.dict(exclude_unset=True)
        for key, value in update_data.items():
            setattr(db_client, key, value)
        db.commit()
        db.refresh(db_client)
    return db_client


def get_parts(db: Session, skip: int = 0, limit: int = 100):
    return db.query(database_models.RepairPart).offset(skip).limit(limit).all()


def create_part(db: Session, part: models.RepairPartCreate):
    db_part = database_models.RepairPart(**part.dict())
    db.add(db_part)
    db.commit()
    db.refresh(db_part)
    return db_part


def delete_part(db: Session, part_id: int):
    db_part = db.query(database_models.RepairPart).filter(database_models.RepairPart.id == part_id).first()
    if db_part:
        db.delete(db_part)
        db.commit()
        return True
    return False


def update_device(db: Session, device_id: int, device_update: models.DeviceUpdate):
    db_device = db.query(database_models.Device).filter(database_models.Device.id == device_id).first()
    if db_device:
        update_data = device_update.dict(exclude_unset=True)
        for key, value in update_data.items():
            setattr(db_device, key, value)
        db.commit()
        db.refresh(db_device)
    return db_device