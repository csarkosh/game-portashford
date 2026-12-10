import tseslint from "typescript-eslint";

export default tseslint.config(
  // `.claude/worktrees/` holds whole second checkouts of this repository. Each carries its own
  // tsconfig.json, which gives typescript-eslint a second candidate project root, and it then fails
  // to parse every file in the repo, so one stray worktree breaks `npm run lint` for the main
  // checkout too. Flat config does not read .gitignore, so the path has to be named here as well.
  // client/public/libs/** (the visit counter) is vendored from a tag, byte for byte: not code this repository writes, so it is not linted.
  { ignores: ["**/dist/**", "client/dist-admin/**", "**/node_modules/**", "site/**", ".claude/worktrees/**", "client/measure/**", "client/public/libs/**"] },
  ...tseslint.configs.recommended,
);
