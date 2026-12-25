# Sample datasets

Choose a file from this folder and select **Import dataset**.

| File | Size | Expected import result |
| --- | ---: | --- |
| [small/orders.csv](small/orders.csv) | 212 B | 8 rows, 2 missing values |
| [small/orders.json](small/orders.json) | 646 B | 8 rows, 2 missing values |
| [small/housing-regression.csv](small/housing-regression.csv) | 1,173 B | 64 rows for Linear regression |
| [large/orders-300k.csv](large/orders-300k.csv) | 7.46 MB | 300,000 rows, 4,983 missing values |
| [large/orders-120k.json](large/orders-120k.json) | 9.88 MB | 120,000 rows, 1,993 missing values |
| [invalid/uneven-columns.csv](invalid/uneven-columns.csv) | 46 B | Each CSV row must have the same number of fields as the header. |
| [invalid/malformed.json](invalid/malformed.json) | 108 B | Enter valid JSON and try again. |

The housing file is synthetic, with price in thousands of USD and a mostly linear relationship between area, bedrooms, age, and price; it is for testing only, not real home valuation.
For a regression run, set `price_kusd` as the target and `area_sqft`, `bedrooms`, and `age_years` as the features.
For K-means, use those three numeric features and start with 3 clusters.

The two small orders files use the fields order_id, region, units, unit_price, and shipped. They represent the same records, including one duplicate row and two rows with missing values.

Try **Group and sum** with region as the group and units as the numeric column. The small files give East 11, North 7, South 5, and West 1.
In **Prepare data**, select both cleaning rules and click **Clean rows**. The profile now shows five rows and zero missing values. Run the same group operation to get East 4, North 5, South 5, and West 1. **Return to original** restores all eight rows.
