from pydantic import BaseModel
from datetime import datetime, date
from typing import Optional


class ClientBase(BaseModel):
    full_name: str
    email: Optional[str] = None
    phone: str
    address: Optional[str] = None
    company_name: Optional[str] = None


class ClientCreate(ClientBase):
    pass


class Client(ClientBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


class DeviceBase(BaseModel):
    device_type: str
    brand: str
    model: str
    serial_number: Optional[str] = None
    problem_description: str
    accessories: Optional[str] = None
    image_url: Optional[str] = None # <-- ДОБАВЬТЕ ЭТУ СТРОКУ


class DeviceCreate(DeviceBase):
    client_id: int


class Device(DeviceBase):
    id: int
    client_id: int
    created_at: datetime

    class Config:
        from_attributes = True


class ClientUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    company_name: Optional[str] = None


class DeviceUpdate(BaseModel):
    device_type: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    problem_description: Optional[str] = None
    accessories: Optional[str] = None
    image_url: Optional[str] = None


class RepairOrderBase(BaseModel):
    diagnosis: Optional[str] = None
    repair_description: Optional[str] = None
    estimated_cost: Optional[float] = None
    priority: str = "medium"
    status: str = "new"
    service_id: Optional[int] = None


class RepairOrderCreate(BaseModel):
    device_id: int
    service_id: int  # Обязательно передаем услугу
    technician_id: int = 1
    custom_price: Optional[float] = None
    diagnosis: Optional[str] = None
    priority: str = "medium"
    status: str = "new"


class RepairOrderUpdate(BaseModel):
    diagnosis: Optional[str] = None
    repair_description: Optional[str] = None
    estimated_cost: Optional[float] = None
    final_cost: Optional[float] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    modifier_name: Optional[str] = None
    estimated_completion_date: Optional[date] = None
    actual_completion_date: Optional[date] = None
    technician_id: Optional[int] = None


class RepairOrder(RepairOrderBase):
    id: int
    order_number: str
    device_id: int
    technician_id: int
    final_cost: Optional[float] = None
    estimated_completion_date: Optional[date] = None
    actual_completion_date: Optional[date] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Новые модели для экспорта
class ExportRequest(BaseModel):
    document_type: str
    order_id: Optional[int] = None
    format: str


class RepairPartBase(BaseModel):
    part_name: str
    part_number: Optional[str] = None
    quantity: int = 0
    unit_cost: float = 0.0
    category: str = "Разное"


class RepairPartCreate(RepairPartBase):
    pass


class RepairPart(RepairPartBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


class LoginRequest(BaseModel):
    username: str
    password: str


class PurchaseRequestBase(BaseModel):
    part_name: str
    quantity: int
    device_type: str = "Не указан"


class PurchaseRequestCreate(PurchaseRequestBase):
    technician_id: int


class PurchaseRequestUpdate(BaseModel):
    status: str


class PurchaseRequest(PurchaseRequestBase):
    id: int
    technician_id: int
    technician_name: Optional[str] = None
    status: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class SupplierBase(BaseModel):
    name: str
    contact_info: Optional[str] = None


class Supplier(SupplierBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


class OrderPartCreate(BaseModel):
    part_id: int
    quantity: int


class OrderPartResponse(BaseModel):
    id: int
    order_id: int
    part_id: int
    quantity: int
    unit_cost: float
    part_name: Optional[str] = None


class ServiceBase(BaseModel):
    name: str
    price: float


class ServiceCreate(ServiceBase):
    pass


class ServiceModel(ServiceBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True
