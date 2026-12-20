from typing import Dict
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import f1_score, roc_auc_score, classification_report
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline

from src.features import build_feature_pipeline, engineer_ratios


def train_churn_model(df: pd.DataFrame, target_col: str = "churned") -> Dict[str, float]:
    """Trains a stratified churn classifier and reports F1 and ROC-AUC on a held-out split."""
    try:
        if target_col not in df.columns:
            raise ValueError(f"Target column '{target_col}' missing from dataset.")
        featured = engineer_ratios(df)
        X = featured.drop(columns=[target_col])
        y = featured[target_col]

        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, random_state=42, stratify=y
        )
        pipeline = Pipeline(
            steps=[
                ("preprocessor", build_feature_pipeline()),
                ("classifier", RandomForestClassifier(n_estimators=200, random_state=42, class_weight="balanced")),
            ]
        )
        cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
        cv_auc = float(cross_val_score(pipeline, X_train, y_train, cv=cv, scoring="roc_auc").mean())

        pipeline.fit(X_train, y_train)
        preds = pipeline.predict(X_test)
        probs = pipeline.predict_proba(X_test)[:, 1]
        print(classification_report(y_test, preds))
        return {
            "cv_roc_auc": round(cv_auc, 4),
            "test_f1": round(float(f1_score(y_test, preds)), 4),
            "test_roc_auc": round(float(roc_auc_score(y_test, probs)), 4),
        }
    except Exception as exc:
        raise RuntimeError(f"Churn model training failed: {exc}") from exc
