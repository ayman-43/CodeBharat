# Customer Churn ML Pipeline

End-to-end customer churn prediction pipeline built with Python, Pandas, Scikit-learn, and Pytest.

## Architecture
- `src/data_loader.py` — Loads & validates CSV/SQL churn records with error handling.
- `src/features.py` — Leak-free preprocessing pipeline using `ColumnTransformer`.
- `src/train.py` — Stratified cross-validation, model training, F1 & ROC-AUC evaluation.
- `sql/extract_customers.sql` — Aggregates 90-day customer engagement signals.
- `tests/test_features.py` — Unit tests verifying shape, nulls, and pipeline hygiene.

## Setup
```bash
pip install -r requirements.txt
pytest -v
python src/train.py
```
