"""
Phase 5.1 — Scikit-learn Preprocessing Pipelines (ColumnTransformer).

- Linear models: median imputation + StandardScaler + OneHotEncoder(handle_unknown='ignore')
- Tree / boosting models: median imputation + OneHotEncoder(handle_unknown='ignore', sparse_output=False)
- Always fitted strictly on training data inside each model's sklearn Pipeline.
"""
from __future__ import annotations

import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from src.features.build_features import CATEGORICAL_FEATURES, NUMERICAL_FEATURES


def build_preprocessor(
    model_family: str = "tree",
    num_features: list[str] | None = None,
    cat_features: list[str] | None = None,
) -> ColumnTransformer:
    """
    Creates an unfitted ColumnTransformer tailored for either 'linear' or 'tree' regressors.
    """
    nums = num_features if num_features is not None else list(NUMERICAL_FEATURES)
    cats = cat_features if cat_features is not None else list(CATEGORICAL_FEATURES)

    if model_family == "linear":
        num_pipe = Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
            ]
        )
    else:
        num_pipe = Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
            ]
        )

    cat_pipe = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False, dtype=np.float32)),
        ]
    )

    return ColumnTransformer(
        transformers=[
            ("num", num_pipe, nums),
            ("cat", cat_pipe, cats),
        ],
        remainder="drop",
    )
