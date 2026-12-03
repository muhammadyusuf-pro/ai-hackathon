"""
Phase 5 — Classic ML Model Registry & Conservative Hyperparameter Grids (9 Models).

Models included:
1. LinearRegression
2. Ridge
3. Lasso
4. DecisionTreeRegressor
5. RandomForestRegressor
6. ExtraTreesRegressor
7. XGBRegressor (if xgboost installed)
8. LGBMRegressor (if lightgbm installed)
9. HistGradientBoostingRegressor
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import numpy as np
from sklearn.ensemble import (
    ExtraTreesRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import Lasso, LinearRegression, Ridge
from sklearn.tree import DecisionTreeRegressor

logger = logging.getLogger(__name__)
RANDOM_SEED = 42


@lru_cache(maxsize=1)
def detect_cuda_gpu() -> bool:
    """Returns True if an NVIDIA CUDA GPU is available and usable by XGBoost."""
    try:
        from xgboost import XGBRegressor

        X_probe = np.array([[0.0, 1.0], [1.0, 0.0], [2.0, 2.0]], dtype=np.float32)
        y_probe = np.array([1.0, 2.0, 3.0], dtype=np.float32)
        probe = XGBRegressor(device="cuda", tree_method="hist", n_estimators=2, max_depth=2, verbosity=0)
        probe.fit(X_probe, y_probe)
        return True
    except Exception:
        return False


@dataclass
class ModelSpec:
    name: str
    family: str  # "linear" | "tree"
    estimator: Any
    param_distributions: dict[str, list[Any]]
    cv_n_jobs: int = 1
    device: str = "cpu"


def get_model_registry(random_seed: int = RANDOM_SEED, use_gpu: bool = True) -> list[ModelSpec]:
    cuda_available = use_gpu and detect_cuda_gpu()
    if cuda_available:
        logger.info("CUDA GPU detected: XGBRegressor will train on GPU (device='cuda', tree_method='hist').")

    specs: list[ModelSpec] = [
        ModelSpec(
            name="LinearRegression",
            family="linear",
            estimator=LinearRegression(),
            param_distributions={},
            cv_n_jobs=1,
            device="cpu",
        ),
        ModelSpec(
            name="Ridge",
            family="linear",
            estimator=Ridge(random_state=random_seed),
            param_distributions={"model__alpha": [0.1, 1.0, 10.0, 50.0, 100.0, 300.0]},
            cv_n_jobs=4,
            device="cpu",
        ),
        ModelSpec(
            name="Lasso",
            family="linear",
            estimator=Lasso(random_state=random_seed, max_iter=1500, tol=1e-2),
            param_distributions={"model__alpha": [0.5, 1.0, 10.0, 50.0, 150.0]},
            cv_n_jobs=4,
            device="cpu",
        ),
        ModelSpec(
            name="DecisionTreeRegressor",
            family="tree",
            estimator=DecisionTreeRegressor(random_state=random_seed),
            param_distributions={
                "model__max_depth": [6, 10, 14, 18],
                "model__min_samples_split": [4, 10, 20],
                "model__min_samples_leaf": [2, 5, 10],
            },
            cv_n_jobs=4,
            device="cpu",
        ),
        ModelSpec(
            name="RandomForestRegressor",
            family="tree",
            estimator=RandomForestRegressor(
                random_state=random_seed,
                n_jobs=-1,
                bootstrap=True,
                max_samples=0.5,
            ),
            param_distributions={
                "model__n_estimators": [60, 100, 140],
                "model__max_depth": [10, 14, 18],
                "model__min_samples_split": [4, 10],
                "model__min_samples_leaf": [2, 5, 10],
                "model__max_features": ["sqrt", 0.5, 0.7],
            },
            cv_n_jobs=1,  # Forest already parallelizes across all CPU cores; avoids 16x16 thread thrashing
            device="cpu-multicore",
        ),
        ModelSpec(
            name="ExtraTreesRegressor",
            family="tree",
            estimator=ExtraTreesRegressor(
                random_state=random_seed,
                n_jobs=-1,
                bootstrap=True,
                max_samples=0.5,
            ),
            param_distributions={
                "model__n_estimators": [60, 100, 140],
                "model__max_depth": [10, 14, 18],
                "model__min_samples_split": [4, 10],
                "model__min_samples_leaf": [2, 5, 10],
                "model__max_features": ["sqrt", 0.5, 0.7],
            },
            cv_n_jobs=1,
            device="cpu-multicore",
        ),
        ModelSpec(
            name="HistGradientBoostingRegressor",
            family="tree",
            estimator=HistGradientBoostingRegressor(random_state=random_seed),
            param_distributions={
                "model__max_iter": [120, 200, 300],
                "model__max_depth": [6, 10, None],
                "model__learning_rate": [0.03, 0.06, 0.1],
                "model__min_samples_leaf": [10, 20, 40],
            },
            cv_n_jobs=1,
            device="cpu-multicore",
        ),
    ]

    try:
        from xgboost import XGBRegressor

        xgb_kwargs: dict[str, Any] = {
            "random_state": random_seed,
            "objective": "reg:squarederror",
            "tree_method": "hist",
            "verbosity": 0,
        }
        if cuda_available:
            xgb_kwargs["device"] = "cuda"
        else:
            xgb_kwargs["n_jobs"] = -1

        specs.append(
            ModelSpec(
                name="XGBRegressor",
                family="tree",
                estimator=XGBRegressor(**xgb_kwargs),
                param_distributions={
                    "model__n_estimators": [150, 250, 400],
                    "model__max_depth": [4, 6, 8],
                    "model__learning_rate": [0.03, 0.06, 0.1],
                    "model__subsample": [0.75, 0.9, 1.0],
                    "model__colsample_bytree": [0.75, 0.9, 1.0],
                },
                cv_n_jobs=1,  # Sequential on GPU (or multi-core CPU) avoids VRAM/thread contention
                device="cuda" if cuda_available else "cpu-multicore",
            )
        )
    except ImportError:
        logger.warning("xgboost is not installed — skipping XGBRegressor (install via ml_requirements.txt).")

    try:
        from lightgbm import LGBMRegressor

        specs.append(
            ModelSpec(
                name="LGBMRegressor",
                family="tree",
                estimator=LGBMRegressor(
                    random_state=random_seed,
                    n_jobs=-1,
                    force_col_wise=True,
                    verbose=-1,
                ),
                param_distributions={
                    "model__n_estimators": [150, 250, 400],
                    "model__max_depth": [5, 8, -1],
                    "model__learning_rate": [0.03, 0.06, 0.1],
                    "model__num_leaves": [31, 63, 127],
                    "model__subsample": [0.75, 0.9, 1.0],
                    "model__colsample_bytree": [0.75, 0.9, 1.0],
                },
                cv_n_jobs=1,
                device="cpu-multicore",
            )
        )
    except ImportError:
        logger.warning("lightgbm is not installed — skipping LGBMRegressor (install via ml_requirements.txt).")

    return specs
