import json
import rasterio
from pathlib import Path
import numpy as np

row = 2696
col = 2740
sz = 256

def read_geo_tif(file_name: Path):
    """Returns: data of shape  height, width, bands), transform, CRS"""
    with rasterio.open(file_name, mode="r") as src:
        src_arr = src.read()

    return src_arr.transpose(1, 2, 0)

# Example tile creation with 2025 embeddings
embeds = read_geo_tif("data/2025_foco_bbox_full.tif")
arr = embeds[row:row + sz, col:col + sz, :]
body = json.dumps(np.round(arr.astype(np.float64), 1).tolist(), separators=(",", ":"))
Path("data/tile.js").write_text(f"export default {body};\n")
