"""
Task 4 - Train Logistic Regression and Decision Tree classifiers (CICIDS2017 DDoS)

Uses the 20 features chosen in Task 3 (read from feature_scores.csv), trains both
models, evaluates them on a held-out test set, and saves each one together with
its scaler so it can classify new traffic later (detect_live.py).

Usage:  python train_models.py [path/to/csv]
"""
import sys
import time

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, classification_report, confusion_matrix,
                             f1_score, precision_score, recall_score)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import MinMaxScaler
from sklearn.tree import DecisionTreeClassifier

INPUT = sys.argv[1] if len(sys.argv) > 1 else "Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv"
K = 20

# ---------------------------------------------------------------- 1. Data
features = pd.read_csv("feature_scores.csv")["feature"].head(K).tolist()

df = pd.read_csv(INPUT, low_memory=False)
df.columns = df.columns.str.strip()
df["Label"] = df["Label"].str.strip()

data = df[features + ["Label"]].replace([np.inf, -np.inf], np.nan).dropna()

# About a third of the rows are exact copies of another row. They are kept on
# purpose: the most common DDoS flow (4 tiny packets to port 80, no reply) appears
# 22,965 times, and deduplicating shrinks it to one row that can end up only in
# the test set - the model then never learns it and misses ~18% of real attacks.
# The cost is that copies in both sets make the test scores a little optimistic.
print(f"Using {len(data):,} flows ({data.duplicated().sum():,} are repeated feature vectors)")

X = data[features]
y = (data["Label"] != "BENIGN").astype(int)  # BENIGN -> 0, DDoS -> 1

# 80% to train, 20% to test; stratify keeps the BENIGN/DDoS ratio the same in both
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, stratify=y, random_state=42
)
print(f"Train: {len(X_train):,} flows   Test: {len(X_test):,} flows\n")

# ---------------------------------------------------------------- 2. Models
# Each model is a pipeline: MinMaxScaler -> classifier. The scaler learns min/max
# from the training set only, and is saved with the model so new traffic is
# scaled exactly the same way.
models = {
    "Logistic Regression": ("logreg.joblib", LogisticRegression(max_iter=1000)),
    "Decision Tree": ("dtree.joblib", DecisionTreeClassifier(random_state=42)),
}

for name, (filename, classifier) in models.items():
    pipeline = make_pipeline(MinMaxScaler(), classifier)

    start = time.time()
    pipeline.fit(X_train, y_train)
    train_time = time.time() - start

    y_pred = pipeline.predict(X_test)
    tn, fp, fn, tp = confusion_matrix(y_test, y_pred).ravel()

    print("=" * 60)
    print(f"{name}  (trained in {train_time:.1f}s)")
    print("=" * 60)
    print(f"Accuracy : {accuracy_score(y_test, y_pred):.4f}")
    print(f"Precision: {precision_score(y_test, y_pred):.4f}   (of flows flagged DDoS, share that really were)")
    print(f"Recall   : {recall_score(y_test, y_pred):.4f}   (of real DDoS flows, share that were caught)")
    print(f"F1-score : {f1_score(y_test, y_pred):.4f}")
    print("\nConfusion matrix:")
    print(f"                 predicted BENIGN  predicted DDoS")
    print(f"  actual BENIGN  {tn:>16,}  {fp:>14,}")
    print(f"  actual DDoS    {fn:>16,}  {tp:>14,}")
    print("\n" + classification_report(y_test, y_pred, target_names=["BENIGN", "DDoS"], digits=4))

    if name == "Decision Tree":
        importances = pd.Series(classifier.feature_importances_, index=features)
        print("Features the tree relies on most:")
        for feat, imp in importances.sort_values(ascending=False).head(5).items():
            print(f"  {feat:<28} {imp:.3f}")
        print()

    joblib.dump({"name": name, "pipeline": pipeline, "features": features}, filename)
    print(f"Saved to {filename}\n")
