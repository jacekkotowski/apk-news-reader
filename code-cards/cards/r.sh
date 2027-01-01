#!/bin/bash
# Installs the R that runs the cards (cards/r-lock.txt) into a folder and prints what to put first in PATH.   PATH=$(bash cards/r.sh ~/r):$PATH
set -e
L=$(cd "$(dirname "$0")" && pwd)/r-lock.txt; mkdir -p "$1"; cd "$1"; D=$PWD
if [ ! -x env/bin/Rscript ]; then
  curl -fsSL --retry 3 -o mm.tar.bz2 https://conda.anaconda.org/conda-forge/linux-64/micromamba-2.10.0-1.tar.bz2
  echo "ac4e93e4e20c41525042e7c789efc6a3a615a954dfed52afebe83ddafe4199ad  mm.tar.bz2" | sha256sum -c --quiet - >&2
  tar -xjf mm.tar.bz2 bin/micromamba
  MAMBA_ROOT_PREFIX="$D/root" bin/micromamba create -y -q -p "$D/env" --file "$L" >&2
  rm -rf root bin mm.tar.bz2
fi
# tidyclust is not on conda-forge. It is R code only, so it is built from the source in a few seconds. CRAN moves a file to Archive when a newer version comes.
if [ ! -d env/lib/R/library/tidyclust ]; then
  T=tidyclust_0.3.2.tar.gz; C=https://cran.r-project.org/src/contrib
  curl -fsSL --retry 3 -o $T $C/$T || curl -fsSL --retry 3 -o $T $C/Archive/tidyclust/$T
  echo "bf4183a6aece284dca31715e7ec1fa0f57dc17f6b52c09c5b2a2379eb0b61472  $T" | sha256sum -c --quiet - >&2
  PATH="$D/env/bin:$PATH" env/bin/R CMD INSTALL --no-docs --no-test-load $T >&2; rm $T
fi
# The library for matrices (OpenBLAS) takes other steps on another processor, and then a last digit differs (1442.87 or 1442.88). So each machine takes the same ones, on one core.
mkdir -p bin; rm -f bin/Rscript; printf '#!/bin/sh\nOPENBLAS_CORETYPE=Haswell OPENBLAS_NUM_THREADS=1 exec "%s" "$@"\n' "$D/env/bin/Rscript" > bin/Rscript; chmod +x bin/Rscript; echo "$D/bin"
