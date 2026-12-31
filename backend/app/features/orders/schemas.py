from datetime import datetime
from pydantic import BaseModel


class OrderLineOut(BaseModel):
    id: str
    natural_key: str
    order_id: str
    line_number: int
    ordered_at: str
    customer_id: str
    customer_name: str
    product_sku: str
    product_name: str
    category: str
    quantity: int
    unit_price: float
    discount: float
    line_total: float
    region: str
    channel: str
    status: str

