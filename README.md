# Security Insider Lab — Group 7

The reproducible package for Labs 2, 3 and 4 is in [`G7_reproducible_package/`](G7_reproducible_package/README.md). Its README explains how to run everything.

## Cloning this repository (Git LFS required)

Two large data files are stored with [Git LFS](https://git-lfs.com/):

| File | Size |
| --- | --- |
| `G7_reproducible_package/lab2/lab2.pcapng` | ~159 MB |
| `G7_reproducible_package/data/Friday-WorkingHours-Afternoon-DDos.pcap_ISCX.csv` | ~92 MB |

If you clone without Git LFS, these files will be small text placeholders, not the real data, and the labs will fail.

### 1. Install Git LFS (once per machine)

```bash
# macOS
brew install git-lfs
# Debian / Ubuntu
sudo apt install git-lfs
# Windows: included with Git for Windows

git lfs install
```

### 2. Clone

```bash
git clone https://github.com/abdelrahmanfarid/Security-insider-lab-.git
cd Security-insider-lab-
```

With Git LFS installed, `git clone` downloads the large files automatically.

### 3. Check the files

```bash
git lfs ls-files
```

Both files should be listed with a `*` (downloaded). A `-` means only the placeholder is present.

### Already cloned without LFS?

```bash
git lfs install
git lfs pull
```

### Downloading as a ZIP

GitHub's **Download ZIP** button may not include the LFS files. Clone with Git instead.

## Adding new large files

GitHub rejects files over 100 MB. Before committing one, track it with LFS:

```bash
git lfs track "path/to/bigfile"
git add .gitattributes path/to/bigfile
git commit -m "Add bigfile via LFS"
```
