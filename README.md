# Tessera channel viewer

This is a quick-and-dirty tool generated to visual [Tessera embeddings](https://geotessera.org/). It was generated with the help of Claude.

## Add tiles

Each tile is `data/<id>.js` with a default export shaped `[row][col][channel]`, and an entry in `data/tiles.json`. Use `tools/export_tile.py` to create a tile from downloaded embeddings.

## Run locally

```bash
python3 -m http.server 8000
```
