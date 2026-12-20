import pandas as pd
from src.features import build_feature_pipeline, engineer_ratios


def test_engineer_ratios_zero_tenure():
    df = pd.DataFrame({
        "tenure_months": [0, 12],
        "monthly_charges": [50.0, 120.0],
        "support_tickets_90d": [2, 1],
        "active_minutes_90d": [100, 400],
        "contract_type": ["month-to-month", "annual"],
    })
    out = engineer_ratios(df)
    assert out["charge_per_month_tenure"].iloc[0] == 50.0
    assert not out.isna().any().any()


def test_feature_pipeline_handles_unknown_category():
    train = pd.DataFrame({
        "tenure_months": [6, 18],
        "monthly_charges": [40.0, 80.0],
        "support_tickets_90d": [1, 0],
        "active_minutes_90d": [200, 500],
        "contract_type": ["monthly", "annual"],
    })
    test = train.copy()
    test["contract_type"] = ["two-year", "monthly"]
    pipe = build_feature_pipeline()
    pipe.fit(train)
    transformed = pipe.transform(test)
    assert transformed.shape[0] == 2
