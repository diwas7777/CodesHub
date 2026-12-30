# Language logos

The SVG files in this folder are the coloured "original" icons from [devicon](https://github.com/devicons/devicon) 2.18.0, which is released under the MIT license:

> The MIT License (MIT)
>
> Copyright (c) 2015 konpa
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The logos themselves are trademarks of their owners. CodesHub uses them only to name the language each snippet is written in, and makes no claim of endorsement.

| File             | devicon icon                               |
| ---------------- | ------------------------------------------ |
| `c.svg`          | `icons/c/c-original.svg`                   |
| `cpp.svg`        | `icons/cplusplus/cplusplus-original.svg`   |
| `csharp.svg`     | `icons/csharp/csharp-original.svg`         |
| `go.svg`         | `icons/go/go-original.svg`                 |
| `html.svg`       | `icons/html5/html5-original.svg`           |
| `java.svg`       | `icons/java/java-original.svg`             |
| `javascript.svg` | `icons/javascript/javascript-original.svg` |
| `php.svg`        | `icons/php/php-original.svg`               |
| `python.svg`     | `icons/python/python-original.svg`         |
| `rust.svg`       | `icons/rust/rust-original.svg`             |
| `typescript.svg` | `icons/typescript/typescript-original.svg` |

Changes from the originals: whitespace between elements and `data-name` attributes are removed, `xlink:href` is replaced with `href`, and ids are renamed to single letters. The shapes and colours are unchanged. `LanguageLogo.astro` prefixes the ids again on every page, so several logos can share one page. A unit test in `src/lib/svg.test.ts` rejects scripts, event handlers, `<foreignObject>`, `<style>` and external references in these files.

The README shows the same logos from [`.github/assets/languages/`](../../../../.github/assets/languages/). Each file there is one of these logos nested in a 48 by 48 tile, white or, for C, dark grey, so it reads on GitHub's light and dark themes. If you add or change a logo here, copy one of those files and replace the inner `<svg>` with the new logo.
