# Data

This folder holds the single dataset file that both labs use, together with checksums to verify it.

| File | Description |
| --- | --- |
| `Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv` | The DDoS day of the **CIC-IDS2017** dataset: 225,745 network flows × 85 columns, labelled `BENIGN` (97,718) or `DDoS` (128,027) |
| `SHA256SUMS.txt` | SHA-256 checksum of the CSV above |
| `SHA256SUMS_lab3_inputs.txt` | SHA-256 checksums of `ddos_top20_scaled.csv` and `feature_scores.csv`, the two files that Lab 2's `preprocess.py` generates from the CSV. Lab 3 uses them as input. |

## Where the dataset comes from

CIC-IDS2017 was published by the Canadian Institute for Cybersecurity (University of New Brunswick). The file is already included here, so **no download is needed**. To get it from the original source yourself:

1. Open https://www.unb.ca/cic/datasets/ids-2017.html and follow the link to the download area on cicresearch.ca.
2. Fill in the short registration form (name, e-mail, organisation).
3. Download `CIC-IDS-2017/CSVs/GeneratedLabelledFlows.zip`.
4. Unzip it. The file is in `TrafficLabelling/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv`.

We used `GeneratedLabelledFlows.zip`, not `MachineLearningCSV.zip`, because it keeps the IP addresses, ports and timestamps. Lab 2 uses them to analyse the attack and then drops them before training.

## Step: verify the file

This uses the `g7-python` image. If you haven't built it yet, build it first from the package folder with `docker build -t g7-python .` (see the main README). Then, from this `data/` folder:

```bash
docker run --rm -v "$PWD":/data -w /data g7-python sha256sum -c SHA256SUMS.txt
```

Expected output:

```
Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv: OK
```

If it says `FAILED`, the file is damaged or a different version. Copy it again from the package or re-download it as described above.

You don't need `SHA256SUMS_lab3_inputs.txt` here. Lab 2 Step 3.2 and Lab 3 Step A2 use it to check that the pre-processing output is identical to ours.
