from sqlalchemy import Column, Integer, String, Text, DateTime, Date, Numeric, ForeignKey, Boolean
from sqlalchemy.sql import func
from .database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True)
    email = Column(String(100), unique=True, index=True)
    password_hash = Column(String(255))
    role = Column(String(20), default="technician")
    full_name = Column(String(100))
    phone = Column(String(20))
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Client(Base):
    __tablename__ = "clients"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(100))
    email = Column(String(100))
    phone = Column(String(20))
    address = Column(Text)
    company_name = Column(String(100))
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Device(Base):
    __tablename__ = "devices"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(Integer, ForeignKey("clients.id"))
    device_type = Column(String(50))
    brand = Column(String(50))
    model = Column(String(50))
    serial_number = Column(String(100))
    problem_description = Column(Text)
    accessories = Column(Text)
    image_url = Column(String(255), nullable=True)  # <-- ДОБАВЬТЕ ЭТУ СТРОКУ
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RepairOrder(Base):
    __tablename__ = "repair_orders"

    id = Column(Integer, primary_key=True, index=True)
    order_number = Column(String(20), unique=True, index=True)
    device_id = Column(Integer, ForeignKey("devices.id"))
    technician_id = Column(Integer, ForeignKey("users.id"), default=1)
    service_id = Column(Integer, ForeignKey("services.id"), nullable=True) # НОВОЕ ПОЛЕ
    status = Column(String(20), default="new")
    priority = Column(String(10), default="medium")
    diagnosis = Column(Text)
    repair_description = Column(Text)
    base_price = Column(Numeric(10, 2), default=0) # Базовая цена из прайса
    estimated_cost = Column(Numeric(10, 2), default=0) # Итоговая цена (база + детали)
    final_cost = Column(Numeric(10, 2))
    estimated_completion_date = Column(Date)
    actual_completion_date = Column(Date)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class RepairPart(Base):
    __tablename__ = "repair_parts"

    id = Column(Integer, primary_key=True, index=True)
    part_name = Column(String(255), nullable=False)
    part_number = Column(String(100))
    quantity = Column(Integer, default=0)
    unit_cost = Column(Numeric(10, 2))
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    category = Column(String(100), default="Разное")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))  # ID пользователя, которому адресовано сообщение
    message = Column(Text)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class PurchaseRequest(Base):
    __tablename__ = "purchase_requests"

    id = Column(Integer, primary_key=True, index=True)
    technician_id = Column(Integer, ForeignKey("users.id"))
    part_name = Column(String(255), nullable=False)
    quantity = Column(Integer, default=1)
    status = Column(String(20), default="new")  # new, completed, rejected
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    device_type = Column(String(100), default="Не указан")


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    contact_info = Column(Text)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class OrderPart(Base):
    __tablename__ = "order_parts"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("repair_orders.id", ondelete="CASCADE"))
    part_id = Column(Integer, ForeignKey("repair_parts.id", ondelete="CASCADE"))
    quantity = Column(Integer, nullable=False)
    unit_cost = Column(Numeric(10, 2), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class ServiceCatalog(Base):
    __tablename__ = "services"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    price = Column(Numeric(10, 2), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
