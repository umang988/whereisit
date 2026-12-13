# ui-tokens

WhereIsIt design tokens as CSS custom properties (`--wi-*`), mapped onto Ionic's theme variables.

- `src/_palette.scss`: colour roles, light and dark. **Placeholder values** until the visual identity is set (see `docs/design/UX.md` §7). A rebrand changes this file only.
- `src/_scale.scss`: spacing (4 px base), type scale, touch target, radius, elevation, motion.
- `src/_ionic.scss`: the mapping onto `--ion-*` variables.
- `src/wi-tokens.scss`: the entry point. Apps add `libs/ui/tokens/src` to `stylePreprocessorOptions.includePaths` and load it after Ionic's CSS with `@use 'wi-tokens';`.

`src/contrast.spec.ts` compiles the stylesheet and checks WCAG 2.2 AA contrast for every text and boundary pair in both modes. Run it with `npx nx test ui-tokens`.
