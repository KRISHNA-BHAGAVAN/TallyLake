## Product Setup (Add Item)
---
• Basic Info: Item Name, Photo attachment.
• Measurement: Primary Unit, optional Secondary Unit with conversion factor.
• Pricing: Sale Price, Purchase Price, Tax Included toggle.
• Inventory: Opening Stock, Low Stock Alert threshold.
• Compliance: HSN code, GST percentage dropdown.

### Add Product form
---
• Item Name: Name of the item being added.

• Photo: Image attachment for the item.

• Primary Unit: Main unit of measurement. - dropdwon field with options listed in [Primary and Secondary Unit Dropdown field options](TallyLake/docs/Inventory/input-field-breakdown.md)

• Add Secondary unit?: Toggle to enable a secondary unit for tracking.

• Secondary Unit: Alternative unit of measurement. [Same Options as Primary Unit but should be different from primary]

• Conversion: Conversion rate between primary and secondary units.

• Sale Price: Selling price per unit.

• Purchase Price: Cost price per unit.

• Tax included: Toggle indicating if prices include tax.

• Opening Stock: Initial quantity of stock. 

• Low Stock Alert: Threshold quantity for low stock notifications.

• As of date: Date for the opening stock balance.

• Add HSN and GST details: Section for tax classification and rates.


## Service Setup (Add Services)
---
• Basic Info: Service Name, Photo attachment.
• Pricing & Unit: Service price, Unit selection, Tax included in price toggle.
• Compliance: SAC code directory, GST percentage dropdown with Custom Tax option (GST% and Cess%).
• Unit Conversion Mechanism: App simplifies conversions by relating each unit to a standard baseline rather than mapping every possible pair directly.
Inventory Reports

### Add Service form
---
• Service Name: Name of the service being added.

• Photo: Image attachment for the service.

• Price: Selling price for the service.

• Unit (NOS): Unit of measurement for the service.

• Tax included in price: Toggle indicating if the price includes tax.

• Add SAC Code & GST %: Expandable section for Service Accounting Code and GST rates.



## Stock In Form
• Quantity field (with unit selection)
• Stock In unit toggle (NOS/KGS)
• Purchase Price field
• Date selector (Stock In unit field)
• Add Notes field (Optional)

## Stock Out Form
• Quantity field (with unit selection when secondary unit is present)
• Stock In unit toggle (NOS/KGS)
• Purchase Price field
• Date selector (Stock In unit field)
• Add Notes field (Optional)

## Item Details & Ledger View
• Metrics Summary: Total Profit Amount, Stocks Sold.
• Ledger List: Chronological tracking of Stock In and Stock Out transactions.
• Transaction Details: Date/Time, movement type (In/Out), quantity affected (NOS/KGS), and unit price.
• Balance Tracking: Displays running stock balance after each transaction.

## Profit Tracker View per Item
• Timeframe Filters: Today, Yesterday, This week, This month, Custom Date to adjust calculation periods.
• Metrics Display: Total Profit Amount, units sold.
• Financial Summary: Total Purchase Price vs. Total Sale Price for the selected period.
• Calculation Logic: Profit is derived from the difference between total sales revenue and total purchase cost of items sold within the chosen timeframe.
• Profit Tracker Details: Summarizes total profit, units sold, and contrasts Total Purchase Price against Total Sale Price under filterable timeframes to evaluate item profitability.

## Edit Item Form
• showcase all input fileds editable except for opening stock. changes made here will result in everywhere the corresponding item involved. 
• Delete Item Option: Allows permanent removal of an item from the inventory list directly within the edit screen.

## Reports:
---
• Stock Summary Report
• Low Stock Summary Report
• Profit & Loss Report