# Tool Depot POS — API Documentation for Recent Updates

This document covers the API and Admin PDF report additions for:

1. **Machine numbers on rental bills** (single bill, list, search, create, and item-level endpoints)
2. **Sales Report** (custom date range, sales only — excludes rentals)
3. **Product prices and types in Stock Reports** (both sale and rental products)

All API endpoints are relative to your base API URL (e.g., `/api/`).

---

## Table of Contents

- [Overview & Authentication](#overview--authentication)
- [Summary of Changes](#summary-of-changes)
- [1. Machine Numbers on Rental Bills](#1-machine-numbers-on-rental-bills)
  - [New Fields](#new-fields)
  - [Behavior Rules](#behavior-rules)
  - [Affected Endpoints](#affected-endpoints)
  - [Example: Single Rental Bill (One Machine)](#example-single-rental-bill-one-machine)
  - [Example: Single Rental Bill (Multiple Machines Across Items)](#example-single-rental-bill-multiple-machines-across-items)
  - [Example: Single Rental Bill (Product Without Machines)](#example-single-rental-bill-product-without-machines)
  - [Example: List Rental Bills](#example-list-rental-bills)
- [2. Sales Report (Sales Only)](#2-sales-report-sales-only)
  - [REST API Endpoint](#rest-api-endpoint)
  - [Query Parameters](#query-parameters)
  - [Business Rules & Serialization Notes](#business-rules--serialization-notes)
  - [Response Fields Reference](#response-fields-reference)
  - [Example Request & Response](#example-request--response)
  - [Admin PDF Report](#admin-pdf-report)
- [3. Product Prices in Stock Reports](#3-product-prices-in-stock-reports)
  - [REST API Endpoint](#rest-api-endpoint-1)
  - [New & Existing Fields per Product Row](#new--existing-fields-per-product-row)
  - [Example Request & Response](#example-request--response-1)
  - [Admin PDF Report](#admin-pdf-report-1)
- [4. Error Responses](#4-error-responses)
- [5. Modified & Added Files](#5-modified--added-files)

---

## Overview & Authentication

### Headers

| Header | Value | Description |
|---|---|---|
| `Authorization` | `Bearer <JWT_ACCESS_TOKEN>` | JWT access token obtained from `POST /api/auth/login/` |
| `Content-Type` | `application/json` | Request payload format (for `POST`/`PUT`/`PATCH`) |

### Permissions

| Endpoint Area | Required Permission |
|---|---|
| Rental bill endpoints (`/api/rentals/...`) | Authenticated user (`IsAuthenticated`) |
| Reports API (`GET /api/reports/`) | Staff / Admin / Superuser (`IsAdminUser`) |
| Admin PDF reports (`POST /admin/reports/`) | Django admin login (staff / superuser) |

### Timezone

All report date boundaries and formatted timestamps use **`Asia/Colombo` (UTC+05:30)**.

---

## Summary of Changes

| Feature | API Endpoint(s) | Admin PDF Endpoint | Key Additions |
|---|---|---|---|
| Machine numbers on rental bills | `GET /api/rentals/{id}/`, `GET /api/rentals/`, `GET /api/rentals/findbybillnumber/`, `POST /api/rentals/`, `GET /api/rentals/all_rented_items/`, plus action endpoints returning `RentalBillSerializer` / `RentalBillItemSerializer` | N/A | Added `machine_number` and `machine_numbers` at both bill level and item level; added `machine_usages` prefetching to prevent N+1 queries |
| Sales Report (sales only) | `GET /api/reports/?report_type=sales&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD` (aliases: `sale`, `sales_report`, `sale_report`) | `POST /admin/reports/` with `report_type=sales` | Custom date range report covering non-cancelled `SaleBill` records and `sale_refund` cash transactions only (no rentals, deposits, fines, or expenses) |
| Stock Report prices & types | `GET /api/reports/?report_type=stock_all` (also `stock_sales`, `stock_rentals`) | `POST /admin/reports/` with `report_type=stock_all` / `stock_sales` / `stock_rentals` | Added `id`, `category_type`, `product_type`, `unit_price`, and `price_formatted` alongside rounded `price` for both sale and rental products; PDF adds `Type` column and formats `Price (Rs.)` |

---

## 1. Machine Numbers on Rental Bills

### New Fields

#### Bill Level (`RentalBillSerializer`)

| Field | Type | Description |
|---|---|---|
| `machine_number` | `string \| null` | Comma-separated machine numbers across all items on the rental bill (e.g. `"M-002, M-003, M-001"`), or `null` if no machines are attached to any item on the bill. |
| `machine_numbers` | `string[]` | List of machine numbers across all items on the rental bill (e.g. `["M-002", "M-003", "M-001"]`), or `[]` if none. |

#### Item Level (`RentalBillItemSerializer`)

| Field | Type | Description |
|---|---|---|
| `machine_number` | `string \| null` | Comma-separated machine numbers assigned to this line item (e.g. `"M-002, M-003"`), or `null` if none. |
| `machine_numbers` | `string[]` | List of machine numbers assigned to this line item (e.g. `["M-002", "M-003"]`), or `[]` if none. Remains accepted as a write-only input field during bill creation and `add_item`. |
| `machines` | `object[]` | Existing array of serialized `Machine` objects (`id`, `product`, `product_name`, `category_name`, `machine_number`, `max_use_count`, `used_count`, `total_used_count`, `last_reset_date`, `needs_reset`, `is_currently_rented`, `is_damaged`, `is_active`, `created_at`). |

### Behavior Rules

- **Single machine:** `machine_number` is `"M-001"` and `machine_numbers` is `["M-001"]`.
- **Multiple machines:** Joined with `", "` (comma + space) in `machine_number`, preserving the item/usage iteration order.
- **No deduplication across products:** If two different products on the same bill happen to share the same machine number (e.g., `"M-001"` on a Hammer Drill and `"M-001"` on an Angle Grinder), both entries are kept in bill-level `machine_numbers` and `machine_number`.
- **Products without registered machines:** `machine_number` is `null` and `machine_numbers` is `[]` at both item and bill levels.
- **Write compatibility:** `machine_numbers` continues to work unchanged as an input array on `POST /api/rentals/` and `POST /api/rentals/{id}/add_item/`. The read value is populated via `RentalBillItemSerializer.to_representation()`.
- **Query optimization:** `RentalBillViewSet.get_queryset()`, `find_by_bill_number()`, and `all_rented_items()` prefetch `machine_usages`, `machine`, `machine__product`, and `machine__product__category` to avoid N+1 database queries.

### Affected Endpoints

| Endpoint | Serializer Used | Level |
|---|---|---|
| `GET /api/rentals/{id}/` | `RentalBillSerializer` | Bill + each item |
| `GET /api/rentals/` | `RentalBillSerializer` (paginated) | Bill + each item |
| `GET /api/rentals/findbybillnumber/?bill_number={query}` | `RentalBillSerializer` (list) | Bill + each item |
| `GET /api/rentals/cancelled/` (alias: `canceled`) | `RentalBillSerializer` (paginated) | Bill + each item |
| `POST /api/rentals/` | `RentalBillSerializer` (response) | Bill + each item |
| `POST /api/rentals/{id}/manual_close/` | `RentalBillSerializer` (nested under `rental`) | Bill + each item |
| `POST /api/rentals/{id}/add_deposit/` | `RentalBillSerializer` (nested under `rental`) | Bill + each item |
| `POST /api/rentals/{id}/return_items/` | `RentalBillSerializer` (nested under `rental`) | Bill + each item |
| `POST /api/rentals/{id}/edit/` | `RentalBillSerializer` (response) | Bill + each item |
| `GET /api/rentals/all_rented_items/` | `RentalBillItemSerializer` (list) | Item level |
| `POST /api/rentals/{id}/add_item/` | `RentalBillItemSerializer` (response) | Item level |

### Example: Single Rental Bill (One Machine)

**Request**
```http
GET /api/rentals/45/
Authorization: Bearer <JWT_ACCESS_TOKEN>
```

**Response (`200 OK`) — relevant fields shown**
```json
{
  "id": 45,
  "bill_number": "RENT-00045",
  "customer": 12,
  "customer_name": "Kasun Perera",
  "customer_mobile": "0771112223",
  "customer_nic": "199112345678",
  "customer_address": "Colombo",
  "status": "active",
  "discount": "0.00",
  "total_deposit": "5000.00",
  "total_rental_fee": "1000.00",
  "remaining_deposit": "5000.00",
  "total_fines": "0.00",
  "payment_method": "cash",
  "machine_number": "M-001",
  "machine_numbers": ["M-001"],
  "items": [
    {
      "id": 91,
      "bill": 45,
      "product": 7,
      "product_name": "Hammer Drill",
      "product_item_number": "ITM-A1B2C3D4",
      "price": "1000.00",
      "quantity": "1.000",
      "rental_start_date": "2026-12-21",
      "rental_end_date": "2026-12-21",
      "returned_date": null,
      "returned_time": null,
      "is_returned": false,
      "rental_days": 1,
      "rental_fee": "1000.00",
      "is_overdue_item": false,
      "machine_number": "M-001",
      "machine_numbers": ["M-001"],
      "machines": [
        {
          "id": 3,
          "product": 7,
          "product_name": "Hammer Drill",
          "category_name": "Power Tools",
          "machine_number": "M-001",
          "max_use_count": 10,
          "used_count": 1,
          "total_used_count": 1,
          "last_reset_date": null,
          "needs_reset": false,
          "is_currently_rented": false,
          "is_damaged": false,
          "is_active": true,
          "created_at": "2026-12-01T08:00:00Z"
        }
      ]
    }
  ]
}
```

### Example: Single Rental Bill (Multiple Machines Across Items)

When two `Hammer Drill` units (`M-002`, `M-003`) and one `Angle Grinder` (`M-001`) are on the same bill:

```json
{
  "id": 46,
  "bill_number": "RENT-00046",
  "machine_number": "M-002, M-003, M-001",
  "machine_numbers": ["M-002", "M-003", "M-001"],
  "items": [
    {
      "id": 92,
      "product": 7,
      "product_name": "Hammer Drill",
      "quantity": "2.000",
      "machine_number": "M-002, M-003",
      "machine_numbers": ["M-002", "M-003"],
      "machines": [
        { "id": 4, "machine_number": "M-002", "product_name": "Hammer Drill" },
        { "id": 5, "machine_number": "M-003", "product_name": "Hammer Drill" }
      ]
    },
    {
      "id": 93,
      "product": 8,
      "product_name": "Angle Grinder",
      "quantity": "1.000",
      "machine_number": "M-001",
      "machine_numbers": ["M-001"],
      "machines": [
        { "id": 9, "machine_number": "M-001", "product_name": "Angle Grinder" }
      ]
    }
  ]
}
```

### Example: Single Rental Bill (Product Without Machines)

```json
{
  "id": 47,
  "bill_number": "RENT-00047",
  "machine_number": null,
  "machine_numbers": [],
  "items": [
    {
      "id": 94,
      "product": 15,
      "product_name": "Extension Ladder",
      "quantity": "2.000",
      "machine_number": null,
      "machine_numbers": [],
      "machines": []
    }
  ]
}
```

### Example: List Rental Bills

**Request**
```http
GET /api/rentals/
Authorization: Bearer <JWT_ACCESS_TOKEN>
```

**Response (`200 OK`) — abbreviated**
```json
{
  "count": 3,
  "next": null,
  "previous": null,
  "total_bill_count": 3,
  "total_overdue_bills_count": 0,
  "total_closed_bills_count": 0,
  "total_open_bills_count": 3,
  "total_unpaid_bills_count": 0,
  "total_cancelled_bills_count": 0,
  "results": [
    {
      "id": 47,
      "bill_number": "RENT-00047",
      "machine_number": null,
      "machine_numbers": [],
      "items": [
        {
          "id": 94,
          "product_name": "Extension Ladder",
          "machine_number": null,
          "machine_numbers": []
        }
      ]
    },
    {
      "id": 46,
      "bill_number": "RENT-00046",
      "machine_number": "M-002, M-003, M-001",
      "machine_numbers": ["M-002", "M-003", "M-001"],
      "items": [
        {
          "id": 92,
          "product_name": "Hammer Drill",
          "machine_number": "M-002, M-003",
          "machine_numbers": ["M-002", "M-003"]
        },
        {
          "id": 93,
          "product_name": "Angle Grinder",
          "machine_number": "M-001",
          "machine_numbers": ["M-001"]
        }
      ]
    },
    {
      "id": 45,
      "bill_number": "RENT-00045",
      "machine_number": "M-001",
      "machine_numbers": ["M-001"],
      "items": [
        {
          "id": 91,
          "product_name": "Hammer Drill",
          "machine_number": "M-001",
          "machine_numbers": ["M-001"]
        }
      ]
    }
  ]
}
```

---

## 2. Sales Report (Sales Only)

Generates a report covering **only sales** (`SaleBill` and `sale_refund` `CashTransaction` records) within a custom date range. Rentals, rental deposits, rental fines, expenses, and cancelled bills/refunds are excluded.

### REST API Endpoint

- **URL:** `GET /api/reports/?report_type=sales&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD`
- **Accepted `report_type` values (aliases):** `sales`, `sale`, `sales_report`, `sale_report`
- **Permissions:** Admin / Staff / Superuser (`IsAdminUser`)

### Query Parameters

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `report_type` | `string` | **Yes** | — | `sales` (or alias `sale`, `sales_report`, `sale_report`). |
| `start_date` | `string` (`YYYY-MM-DD`) | No | `2000-01-01` | Inclusive start date (`00:00:00` `Asia/Colombo`). |
| `end_date` | `string` (`YYYY-MM-DD`) | No | Today (`Asia/Colombo`) | Inclusive end date (`23:59:59.999999` `Asia/Colombo`). `date` is also accepted as an alias for `end_date`. |

### Business Rules & Serialization Notes

- **Sales only:** Queries only `SaleBill` (`is_cancelled=False`) and `CashTransaction` (`transaction_type='cash_out'`, `source='sale_refund'`, excluding cancelled sale bills) in `[start_date, end_date]`. Never includes `RentalBill`, `RentalDepositTransaction`, `RentalFine`, or `Expense` records.
- **Payment method normalization:** Both `'transfer'` and `'bank_transfer'` values on `SaleBill.payment_method` are grouped under `bank_transfer` (`"Bank Transfer"`).
- **Walk-in default:** If `SaleBill.customer_name` is `null` or empty, `customer_name` is reported as `"Walk-in Customer"`.
- **Unit price resolution:** For each sale bill item, `unit_price` uses `item.price` when `item.price > 0`, otherwise falls back to `item.product.price`.
- **Numeric vs formatted values:** Because `ReportDataAPIView` returns a raw dictionary via DRF's `JSONEncoder`, `Decimal` values (`gross_sales`, `total_discount`, `total_sales`, `total_refunds`, `net_sales`, `average_bill_amount`, `unit_price`, `quantity_sold`, `total_amount`, etc.) serialize as JSON **numbers** (e.g. `4901.0`, `450.5`). All `*_formatted` fields serialize as comma-formatted **strings** with 2 decimal places (e.g. `"4,901.00"`).

### Response Fields Reference

Top-level wrapper returned by `GET /api/reports/`:

| Field | Type | Description |
|---|---|---|
| `report_type` | `string` | The `report_type` requested (e.g. `"sales"`). |
| `start_date` | `string` | Effective start date (`YYYY-MM-DD`). |
| `end_date` | `string` | Effective end date (`YYYY-MM-DD`). |
| `data` | `object` | Sales report payload described below. |

Fields inside `data`:

| Field | Type | Description |
|---|---|---|
| `start_date` | `string` | Effective start date (`YYYY-MM-DD`). |
| `end_date` | `string` | Effective end date (`YYYY-MM-DD`). |
| `bills_count` | `integer` | Number of non-cancelled sale bills in the period. |
| `sales_count` | `integer` | Alias of `bills_count`. |
| `gross_sales` | `number` | Sum of `SaleBill.total_amount` before discounts. |
| `gross_sales_formatted` | `string` | Formatted `gross_sales`. |
| `total_discount` | `number` | Sum of `SaleBill.discount`. |
| `total_discount_formatted` | `string` | Formatted `total_discount`. |
| `total_sales` | `number` | Sum of `SaleBill.final_amount` (after discounts, before refunds). |
| `total_sale_income` | `number` | Alias of `total_sales`. |
| `total_sales_formatted` | `string` | Formatted `total_sales`. |
| `total_refunds` | `number` | Sum of non-cancelled `sale_refund` cash-out amounts. |
| `total_refunds_formatted` | `string` | Formatted `total_refunds`. |
| `refunds_count` | `integer` | Number of sale refund transactions in the period. |
| `net_sales` | `number` | `total_sales - total_refunds`. |
| `net_sales_formatted` | `string` | Formatted `net_sales`. |
| `average_bill_amount` | `number` | `total_sales / bills_count` rounded to 2 decimals (`0.0` if `bills_count == 0`). |
| `average_bill_amount_formatted` | `string` | Formatted `average_bill_amount`. |
| `total_quantity_sold` | `number` | Total item quantity across all included sale bills. |
| `total_returned_quantity` | `number` | Total `returned_quantity` across all included sale bill items. |
| `total_cash` / `total_cash_formatted` | `number` / `string` | Total sales (`final_amount`) paid by cash. |
| `total_card` / `total_card_formatted` | `number` / `string` | Total sales (`final_amount`) paid by card. |
| `total_bank_transfer` / `total_bank_transfer_formatted` | `number` / `string` | Total sales (`final_amount`) paid by bank transfer. |
| `payment_methods` | `object` | Map keyed by `"cash"`, `"card"`, and `"bank_transfer"`. Each entry contains `name`, `count`, `total_amount`, `total_amount_formatted`. |
| `payment_methods_breakdown` | `object[]` | Array containing the three entries from `payment_methods` in order (`Cash`, `Card`, `Bank Transfer`). |
| `products_summary` | `object[]` | Per-product summary sorted by descending `total_amount`, then `product_name`. Keys: `product_id`, `item_number`, `product_name`, `category`, `unit`, `unit_price`, `unit_price_formatted`, `quantity_sold`, `returned_quantity`, `total_amount`, `total_amount_formatted`. |
| `sales_by_user` | `object[]` | Per-staff summary sorted by descending `total_amount`, then `created_by`. Keys: `created_by`, `count`, `total_amount`, `total_amount_formatted`. |
| `sales` | `object[]` | Detailed list of sale bills ordered chronologically by `created_at`, `id`. Keys: `id`, `bill_number`, `customer_name`, `date`, `time`, `created_at`, `payment_method`, `payment_method_display`, `created_by`, `total_amount`, `total_amount_formatted`, `discount`, `discount_formatted`, `final_amount`, `final_amount_formatted`, `items_count`, `items` (each item has `product_id`, `item_number`, `product_name`, `unit`, `quantity`, `returned_quantity`, `unit_price`, `unit_price_formatted`, `subtotal`, `subtotal_formatted`). |
| `bills` | `object[]` | Alias of `sales`. |
| `refunds` | `object[]` | Detailed list of sale refunds ordered chronologically. Keys: `id`, `bill_number`, `customer_name`, `amount`, `amount_formatted`, `created_at`, `created_by`, `reference`, `notes`. |

> **Note:** In `products_summary`, `unit_price` reflects the unit price recorded on the first encountered sale line item for that product in the range, while `total_amount` is the exact sum of each line item's `unit_price * quantity` across all included bills.

### Example Request & Response

**Request**
```http
GET /api/reports/?report_type=sales&start_date=2026-10-10&end_date=2026-10-20
Authorization: Bearer <JWT_ACCESS_TOKEN>
```

**Response (`200 OK`)**
```json
{
  "report_type": "sales",
  "start_date": "2026-10-10",
  "end_date": "2026-10-20",
  "data": {
    "start_date": "2026-10-10",
    "end_date": "2026-10-20",
    "bills_count": 3,
    "sales_count": 3,
    "gross_sales": 5402.0,
    "gross_sales_formatted": "5,402.00",
    "total_discount": 501.0,
    "total_discount_formatted": "501.00",
    "total_sales": 4901.0,
    "total_sale_income": 4901.0,
    "total_sales_formatted": "4,901.00",
    "total_refunds": 300.0,
    "total_refunds_formatted": "300.00",
    "refunds_count": 1,
    "net_sales": 4601.0,
    "net_sales_formatted": "4,601.00",
    "average_bill_amount": 1633.67,
    "average_bill_amount_formatted": "1,633.67",
    "total_quantity_sold": 7.0,
    "total_returned_quantity": 0.0,
    "total_cash": 2000.0,
    "total_cash_formatted": "2,000.00",
    "total_card": 2000.0,
    "total_card_formatted": "2,000.00",
    "total_bank_transfer": 901.0,
    "total_bank_transfer_formatted": "901.00",
    "payment_methods": {
      "cash": {
        "name": "Cash",
        "count": 1,
        "total_amount": 2000.0,
        "total_amount_formatted": "2,000.00"
      },
      "card": {
        "name": "Card",
        "count": 1,
        "total_amount": 2000.0,
        "total_amount_formatted": "2,000.00"
      },
      "bank_transfer": {
        "name": "Bank Transfer",
        "count": 1,
        "total_amount": 901.0,
        "total_amount_formatted": "901.00"
      }
    },
    "payment_methods_breakdown": [
      { "name": "Cash", "count": 1, "total_amount": 2000.0, "total_amount_formatted": "2,000.00" },
      { "name": "Card", "count": 1, "total_amount": 2000.0, "total_amount_formatted": "2,000.00" },
      { "name": "Bank Transfer", "count": 1, "total_amount": 901.0, "total_amount_formatted": "901.00" }
    ],
    "products_summary": [
      {
        "product_id": 1,
        "item_number": "ITM-11111111",
        "product_name": "Steel Hammer",
        "category": "Hardware Sell",
        "unit": "Pieces",
        "unit_price": 1200.0,
        "unit_price_formatted": "1,200.00",
        "quantity_sold": 3.0,
        "returned_quantity": 0.0,
        "total_amount": 3600.0,
        "total_amount_formatted": "3,600.00"
      },
      {
        "product_id": 2,
        "item_number": "ITM-22222222",
        "product_name": "Work Gloves",
        "category": "Hardware Sell",
        "unit": "Pair",
        "unit_price": 450.5,
        "unit_price_formatted": "450.50",
        "quantity_sold": 4.0,
        "returned_quantity": 0.0,
        "total_amount": 1802.0,
        "total_amount_formatted": "1,802.00"
      }
    ],
    "sales_by_user": [
      {
        "created_by": "sr_admin",
        "count": 3,
        "total_amount": 4901.0,
        "total_amount_formatted": "4,901.00"
      }
    ],
    "sales": [
      {
        "id": 10,
        "bill_number": "SALE-000010",
        "customer_name": "Cash Buyer",
        "date": "2026-10-10",
        "time": "11:30",
        "created_at": "2026-10-10 11:30",
        "payment_method": "cash",
        "payment_method_display": "Cash",
        "created_by": "sr_admin",
        "total_amount": 2400.0,
        "total_amount_formatted": "2,400.00",
        "discount": 400.0,
        "discount_formatted": "400.00",
        "final_amount": 2000.0,
        "final_amount_formatted": "2,000.00",
        "items_count": 1,
        "items": [
          {
            "product_id": 1,
            "item_number": "ITM-11111111",
            "product_name": "Steel Hammer",
            "unit": "Pieces",
            "quantity": 2.0,
            "returned_quantity": 0.0,
            "unit_price": 1200.0,
            "unit_price_formatted": "1,200.00",
            "subtotal": 2400.0,
            "subtotal_formatted": "2,400.00"
          }
        ]
      }
    ],
    "bills": [
      "... (same array as sales) ..."
    ],
    "refunds": [
      {
        "id": 51,
        "bill_number": "SALE-000010",
        "customer_name": "Cash Buyer",
        "amount": 300.0,
        "amount_formatted": "300.00",
        "created_at": "2026-10-15 14:00",
        "created_by": "sr_admin",
        "reference": "Refund SALE-000010",
        "notes": ""
      }
    ]
  }
}
```

### Admin PDF Report

- **URL:** `POST /admin/reports/` (requires Django Admin session authentication)
- **Form Fields:**
  - `report_type`: `sales` (labeled **Sales Report**)
  - `start_date`: optional `YYYY-MM-DD` (defaults to `2000-01-01` if blank)
  - `end_date`: optional `YYYY-MM-DD` (defaults to today in `Asia/Colombo` if blank)
- **Response:** `200 OK` with `Content-Type: application/pdf` and `Content-Disposition: attachment; filename="sales_<YYYYMMDDHHMM>.pdf"`
- **Rendered Template:** `templates/reports/sales_report.html`
- **Included Sections:**
  1. **Sales Summary** (Total Sale Bills, Gross Sales, Total Discount, Total Sales, Sale Refunds, Average Bill Amount, Net Sales)
  2. **Payment Methods Breakdown** (Cash, Card, Bank Transfer)
  3. **Product Sales Summary** (shown when at least one item was sold)
  4. **Detailed Sale Bills** (Bill No, Date & Time, Customer, Method, Staff, Discount, Final Amount)
  5. **Sale Refunds** (shown when at least one sale refund occurred)

---

## 3. Product Prices in Stock Reports

All three stock reports now include product price (for both **sale** and **rental** products), formatted price, product ID, and product type (`sell`/`rent` and `Selling`/`Renting`).

### REST API Endpoint

- **URL:** `GET /api/reports/?report_type={type}`
- **Supported `report_type` values:**
  - `stock_all` — all active products (both sale and rental)
  - `stock_sales` — only active sale products (`category_type = "sell"`)
  - `stock_rentals` — only active rental products (`category_type = "rent"`)
- **Permissions:** Admin / Staff / Superuser (`IsAdminUser`)
- **Notes:**
  - Only active products (`is_active=True`) are returned.
  - Cancelled `StockMovement` records are excluded from `current_stock` calculations.
  - Products with `is_stock_tracked=False` return `"No Stock"` for `current_stock`.

### New & Existing Fields per Product Row

| Field | Type | Status | Description |
|---|---|---|---|
| `id` | `integer` | **New** | Product primary key ID. |
| `item_number` | `string` | Existing | Unique product item number (e.g. `"ITM-11111111"`). |
| `name` | `string` | Existing | Product name. |
| `category` | `string` | Existing | Category name. |
| `category_type` | `string` | **New** | Category type code: `"sell"` or `"rent"`. |
| `product_type` | `string` | **New** | Human-readable type label: `"Selling"` or `"Renting"`. |
| `price` | `number` | Updated (rounded) | Product price rounded to 2 decimal places (sale price or rental daily rate). |
| `unit_price` | `number` | **New** | Alias of `price`. |
| `price_formatted` | `string` | **New** | Comma-formatted price string (e.g. `"1,200.00"`, `"2,500.00"`). |
| `current_stock` | `string` | Existing | Current stock string (e.g. `"20.000"`), or `"No Stock"` if not stock tracked. |
| `unit` | `string` | Existing | Unit display label (e.g. `"Pieces"`, `"Pair"`). |

### Example Request & Response

**Request**
```http
GET /api/reports/?report_type=stock_all
Authorization: Bearer <JWT_ACCESS_TOKEN>
```

**Response (`200 OK`)**
```json
{
  "report_type": "stock_all",
  "start_date": "2000-01-01",
  "end_date": "2026-12-21",
  "data": [
    {
      "id": 1,
      "item_number": "ITM-11111111",
      "name": "Steel Hammer",
      "category": "Hardware Sell",
      "category_type": "sell",
      "product_type": "Selling",
      "price": 1200.0,
      "unit_price": 1200.0,
      "price_formatted": "1,200.00",
      "current_stock": "20.000",
      "unit": "Pieces"
    },
    {
      "id": 2,
      "item_number": "ITM-22222222",
      "name": "Work Gloves",
      "category": "Hardware Sell",
      "category_type": "sell",
      "product_type": "Selling",
      "price": 450.5,
      "unit_price": 450.5,
      "price_formatted": "450.50",
      "current_stock": "50.000",
      "unit": "Pair"
    },
    {
      "id": 3,
      "item_number": "ITM-33333333",
      "name": "Rotary Drill",
      "category": "Machinery Rent",
      "category_type": "rent",
      "product_type": "Renting",
      "price": 2500.0,
      "unit_price": 2500.0,
      "price_formatted": "2,500.00",
      "current_stock": "5.000",
      "unit": "Pieces"
    }
  ]
}
```

### Admin PDF Report

- **URL:** `POST /admin/reports/` (requires Django Admin session authentication)
- **Form Fields:** `report_type` set to `stock_all`, `stock_sales`, or `stock_rentals`
- **Response:** `200 OK` with `Content-Type: application/pdf` and `Content-Disposition: attachment; filename="<report_type>_<YYYYMMDDHHMM>.pdf"`
- **Rendered Template:** `templates/reports/stock_report.html`
- **Columns:** `Item No`, `Product`, `Category`, `Type` (`Selling` / `Renting`, **new**), `Price (Rs.)` (`Rs. {{ item.price_formatted }}`, **updated**), `Current Stock`, and manual check column.

---

## 4. Error Responses

| Status | Condition | Example Body |
|---|---|---|
| `400 Bad Request` | Missing `report_type` query parameter | `{"error": "report_type is required"}` |
| `400 Bad Request` | Invalid `start_date` format | `{"error": "Invalid start_date format. Use YYYY-MM-DD"}` |
| `400 Bad Request` | Invalid `end_date` format | `{"error": "Invalid end_date format. Use YYYY-MM-DD"}` |
| `400 Bad Request` | Unknown `report_type` | `{"error": "Invalid report_type"}` |
| `401 Unauthorized` | Missing or invalid JWT token | `{"detail": "Authentication credentials were not provided."}` |
| `403 Forbidden` | Non-admin user calling `GET /api/reports/` | `{"detail": "You do not have permission to perform this action."}` |

---

## 5. Modified & Added Files

- `tool_depot_app/serializers.py` — Added `machine_number` and `machine_numbers` read representations to `RentalBillSerializer` and `RentalBillItemSerializer`.
- `tool_depot_app/views.py` — Added `machine_usages` prefetching in `RentalBillViewSet`; registered `sales` report in `ReportForm`, `AdminReportView`, and `ReportDataAPIView`.
- `tool_depot_app/reports.py` — Added `get_sales_report_data()` and added `id`, `category_type`, `product_type`, `unit_price`, and `price_formatted` (plus rounded `price`) to `get_stock_report_data()`.
- `templates/reports/sales_report.html` — New Admin PDF template for the Sales Report.
- `templates/reports/stock_report.html` — Added `Type` column and formatted `Price (Rs.)` column for all stock reports.
- `templates/admin/report_form.html` — Added contextual help text for the `sales` report option.
- `tool_depot_app/tests.py` — Added `RentalBillMachineNumberTests` and `SalesAndStockPriceReportTests`.
