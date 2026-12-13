# Homebrew formula for agent-report-card.
# Copy to prashantagarwal/homebrew-tap as Formula/agent-report-card.rb after the
# npm release, and fill sha256 with:
#   curl -sL https://registry.npmjs.org/agent-report-card/-/agent-report-card-0.1.0.tgz | shasum -a 256
class AgentReportCard < Formula
  desc "Grade your coding agents from your own local logs"
  homepage "https://github.com/prashantagarwal/agent-report-card"
  url "https://registry.npmjs.org/agent-report-card/-/agent-report-card-0.1.0.tgz"
  sha256 "REPLACE_WITH_SHA256"
  license "MIT"

  depends_on "node"

  def install
    system "npm", "install", *std_npm_args
    bin.install_symlink Dir["#{libexec}/bin/*"]
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/agent-report-card --version")
  end
end
