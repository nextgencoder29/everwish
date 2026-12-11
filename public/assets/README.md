# Everwish assets

- `tree-designs/` holds the 9 tree illustrations: the owner's own images, cut out
  to transparent PNG (1000 px tall). Placement geometry for each comes from
  `scripts/compute-tree-geometry.py`.
- `scenes/` holds the 5 scenes the owner delivered (JPG).
- The ornaments, wish cards and other remaining art are **interim files**,
  cropped from the owner's "Complete Asset Pack" overview sheet
  (`docs/design-intake/batch-01/`) by `scripts/extract-sheet-assets.py`, because
  their individual original files have not been delivered yet. They are low
  resolution (about 60 to 140 px).

To upgrade an interim file, drop the original in at the **same path**. No code
changes are needed; the paths come from the database catalog. When you replace a
picture that is already live, give it a new file name or folder instead, because
browsers and the image optimizer cache images by URL.
