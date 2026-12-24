-- Store whether a requisition is consumed in MySQL itself, instead of having
-- the API work it out from the line items on every request.
ALTER TABLE `requisitions`
  ADD COLUMN `is_consumed` tinyint(1) NOT NULL DEFAULT 0 AFTER `approved_by`;

-- Back-fill the rows that already exist, using the same rule the app applies
-- (every line item consumable, nothing returned, nothing lost).
UPDATE `requisitions` r
SET r.`is_consumed` = 1
WHERE NOT EXISTS (
  SELECT 1 FROM `requisition_items` i
  WHERE i.`requisition_id` = r.`id`
    AND (
      i.`is_consumable` = 0
      OR i.`returned_quantity` <> 0
      OR i.`quantity_lost` <> 0
    )
)
AND EXISTS (
  SELECT 1 FROM `requisition_items` i2
  WHERE i2.`requisition_id` = r.`id`
);
