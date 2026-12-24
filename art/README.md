# The player, in 3D

Every part of the page's Walkman is rendered from one model, in the same light and the same frame, so the pictures stack exactly.

- `kit.py`: materials, shapes, camera
- `model.py`: the player, cassette, plugs, headphones and case, with every measurement in centimetres
- `passes.py`: renders each part to `out/`
- `pack.py`: turns `out/` into the WebP files in `app/web`

```sh
cd art
uv run --python 3.13 --with bpy==5.3.1 python passes.py        # everything, or: passes.py lid phones
uv run --with pillow --with numpy python pack.py
```

The positions in `app/web/radio.css` are pixels of the 1498 by 1786 frame. The lettering is [Michroma](https://fonts.google.com/specimen/Michroma), under the SIL Open Font License.
