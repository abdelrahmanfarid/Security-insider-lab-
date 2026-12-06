"""Compare a fresh run (artifacts/comparison.csv) with our submitted results
(expected_outputs/artifacts/comparison.csv).

Confusion-matrix counts must match exactly; metric columns may differ by a
tiny floating-point amount (ROC AUC of the neural networks can change in the
8th decimal). Training times are machine-dependent and are not compared.
"""
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent
new = pd.read_csv(ROOT / 'artifacts/comparison.csv').set_index('Model').sort_index()
ref = pd.read_csv(ROOT / 'expected_outputs/artifacts/comparison.csv').set_index('Model').sort_index()

ok = True
if list(new.index) != list(ref.index):
    print('Different models:', list(new.index), 'vs', list(ref.index))
    sys.exit(1)

for model in ref.index:
    problems = []
    for col in ['TN', 'FP', 'FN', 'TP']:
        if new.at[model, col] != ref.at[model, col]:
            problems.append(f'{col} {new.at[model, col]} != {ref.at[model, col]}')
    for col in ['Accuracy', 'F1', 'Precision', 'Recall', 'ROC AUC']:
        if abs(new.at[model, col] - ref.at[model, col]) > 1e-6:
            problems.append(f'{col} {new.at[model, col]:.7f} != {ref.at[model, col]:.7f}')
    status = 'OK      ' if not problems else 'DIFFERS '
    ok &= not problems
    print(f'{status} {model:<18} FP={new.at[model, "FP"]:<3} FN={new.at[model, "FN"]:<3} '
          f'F1={new.at[model, "F1"]:.5f}  ' + '; '.join(problems))

print('\nAll results match the report.' if ok else '\nSome results differ (see above).')
sys.exit(0 if ok else 1)
