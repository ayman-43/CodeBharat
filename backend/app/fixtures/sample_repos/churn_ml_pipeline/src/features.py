from typing import List
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


NUMERIC_COLS: List[str] = ["tenure_months", "monthly_charges", "support_tickets_90d", "active_minutes_90d"]
CATEGORICAL_COLS: List[str] = ["contract_type"]


def build_feature_pipeline() -> ColumnTransformer:
    """Builds a leak-free ColumnTransformer fitted strictly on training folds."""
    num_pipe = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    cat_pipe = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore")),
        ]
    )
    return ColumnTransformer(
        transformers=[
            ("num", num_pipe, NUMERIC_COLS),
            ("cat", cat_pipe, CATEGORICAL_COLS),
        ]
    )


def engineer_ratios(df: pd.DataFrame) -> pd.DataFrame:
    """Creates domain ratio features while avoiding division by zero."""
    out = df.copy()
    out["charge_per_month_tenure"] = out["monthly_charges"] / (out["tenure_months"].clip(lower=1))
    out["ticket_rate"] = out["support_tickets_90d"] / (out["tenure_months"].clip(lower=1))
    return out
