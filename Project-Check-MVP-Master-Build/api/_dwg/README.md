# api/_dwg

Files used by `api/drawing-dwg.js` to read DWG drawings.

- `dwg2dxf.gz` – gzip of the stripped x86-64 `dwg2dxf` program from **LibreDWG 0.15**, built in a Vercel Sandbox. It links only libc and libm.
  - Licence: GPL-3.0-or-later.
  - Source: https://ftp.gnu.org/gnu/libredwg/libredwg-0.15.tar.xz
  - It is run only as a separate program inside a Vercel Sandbox (network denied, 30 s timeout, 1 GB memory cap). It is never linked into or loaded by the Project Check code.
- `dxf-summary.js` – small dependency-free script, run inside the same sandbox, that turns the DXF into a compact JSON summary (layers, title-block attributes, dimensions, text; text from unused blocks is dropped).
