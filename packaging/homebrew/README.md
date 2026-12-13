# Homebrew tap

1. Publish the npm package first (the formula installs the npm tarball).
2. Create a public repo named `homebrew-tap` under your account.
3. Copy `agent-report-card.rb` to `Formula/agent-report-card.rb` there, and fill `sha256`:
   `curl -sL https://registry.npmjs.org/agent-report-card/-/agent-report-card-0.1.0.tgz | shasum -a 256`
4. Users then run `brew install prashantagarwal/tap/agent-report-card`.

For each new version, update `url` and `sha256`.
