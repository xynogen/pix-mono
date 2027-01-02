# Contributing to pix-mono

Thanks for wanting to help. Read this before you open a PR, so neither of us wastes an evening.

> **Selling or promoting a product? Email me at
> [fikri@xynogen.xyz](mailto:fikri@xynogen.xyz), not the issue tracker,** and say
> what you're offering in return. See
> [Third-party product placement](#third-party-product-placement).

## This is an opinionated project

I built Pix for my own workflow, and it happens to be open source. The colors,
the layout, the information density, the single-line footer: I chose all of them
on purpose. They match how my terminal looks and how I work every day.

### What that means for your PR

I welcome bug fixes. If something crashes, loses data or behaves incorrectly,
open an issue or a PR. A regression test helps a lot.

I also welcome new tools, skills and integrations, as long as they do something
Pix can't already do through a generic extension or config option. Adding a
provider's name to the docs, examples, defaults or discovery results doesn't
count as a new capability. The [placement policy](#third-party-product-placement)
covers that.

Style changes are a different story, and I may decline them. "This color should
be different" or "this should be configurable" is a preference, not a bug, and
mine wins. That covers (among other things):

- color schemes and theme defaults
- footer layout and segment order
- how tool output is formatted and rendered
- icons and typography
- information density and truncation

Some of these might become configurable one day. It isn't a priority, and feature
requests won't set the schedule.

If you want a different look, fork it. The theme system (`pix-themes`) and the
config file (`~/.pi/agent/pix.json`) also let you adjust your own setup without
changing anything upstream.

## Forks: keep attribution, send fixes back

Fork away. The MIT license lets you use, change, publish and even sell copies, on
one condition: the copyright notice and license text stay (see `LICENSE`).

So don't remove the `Copyright (c) 2026 xynogen` line, delete or rewrite
`LICENSE`, re-scope the packages to hide where they came from, or pass the work
off as entirely yours. That breaks the license, which is the only thing that lets
your fork exist.

And if you fix a real bug or add something that isn't specific to your setup,
please send it back as a PR or an issue against `main`. The license doesn't force
you to. But a useful fix stuck in a private fork helps only one person, and
everyone else keeps hitting the bug. Your colors, layout and private
integrations can stay in your fork. That's what it's for.

## Third-party product placement

I'm open to partnerships. I'm not open to free advertising.

Anyone can already wire up any server, SDK or endpoint through `.mcp.json` or the
config file. Putting your product's name in my docs or defaults mostly gets you
distribution. So the deal has to get me something too: money, sponsorship, paid
development time, service credits, hardware, or other support I can actually use.
"Could you add us?" with nothing attached is a no. So is exposure, and so is
including you "only as an example".

Email [fikri@xynogen.xyz](mailto:fikri@xynogen.xyz) with:

1. what you want added
2. what Pix users get from it
3. what I get, and for how long

**Don't open a PR with any of the changes below until I've approved it in writing
by email.** I may close it without review. Approval only means I'll look at it,
not that I'll merge it.

- Naming or promoting a third-party product, service, server, endpoint, API, SDK,
  package, install command, link, badge or sign-up flow in documentation,
  examples, templates, generated config, discovery results, setup flows or
  defaults.
- Presenting a provider as recommended, canonical, featured, preferred, easiest
  or default, or listing it more prominently than comparable alternatives.
- Adding a vendor-specific direct or transitive dependency, wrapper, credential
  flow, analytics or telemetry hook, hosted-service dependency or network route.

### What money doesn't buy

An approved change still has to meet these:

- **Disclosure.** Tell me about any employment, contract, sponsorship,
  investment, referral deal, maintainer role or other financial or organizational
  tie to the product or its operator. This applies to paid, free-tier, open
  source and "community" offerings alike. If something important turns up after
  the merge, I revert it, however good the code is.
- **Opt-in.** It can't change defaults, send data to a third party without saying
  so, or require an account for something that already works without one.
- **Labelled.** A paid mention says it's sponsored. Sponsorship doesn't make a
  provider the default or the "recommended" choice, and listing a few token
  alternatives doesn't make promotion neutral.
- **Useful.** It has to make Pix better for the people using it. A worse option
  dressed up as choice doesn't qualify.

This applies to PRs, issues, discussions, generated content and every other
channel the project manages. I may close submissions, remove promotional
material, revert merged changes or restrict people who promote repeatedly or
deceptively. Pix promises no hidden intent and no silent routing, and the repo
follows the same rule.

## Platform support

Linux comes first. macOS works and I test it now and then. Windows support is
minimal: I'll take a Windows fix if it doesn't complicate the Linux and macOS
code, but Windows-only features and workarounds are low priority.

## Before you open a PR

1. Run the checks:

   ```bash
   bun run ci          # lint + format (biome)
   bun run typecheck   # tsc across all packages
   bun run test        # all tests (isolated)
   ```

2. Add tests for new behavior and bug fixes. I'll ask for them before merging.
3. Keep one logical change per PR. Don't bundle style tweaks with a bug fix.
4. If your change affects a published package, bump the version in its
   `package.json`. The publish pipeline checks for version bumps.

## Reporting issues

Open a GitHub issue with:

- what you expected and what happened
- steps to reproduce
- your terminal emulator and OS
- your Pi version (`pi --version`) and pix-core version

## License

Your contributions are licensed under the project's MIT license.
