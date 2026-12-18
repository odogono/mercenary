# CI

Pull-request checks, the Published Site and the Solution Playthroughs run on GitHub Actions (`.github/workflows/`). The nightly browser e2e tests run on Woodpecker, on the same agents as the other odgn repositories.

| Pipeline                                 | What it runs                                                                                                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`e2e.yaml`](../../.woodpecker/e2e.yaml) | `bun run test:e2e` in four shards, each its own workflow. It runs on the `nightly` cron registered in the repository's Woodpecker settings (daily at 03:00, on `main`) or by hand. |

Woodpecker keeps no artifacts, so a failure's detail is in the step's log.

## The image

Every step runs in `mercenary-ci:<date>`, built from [`Dockerfile`](Dockerfile): Bun, Node, Git and Playwright's Chromium.

The agents only use local images, and a pipeline may run on either Linux agent: taito's, which is amd64, or almere's Colima VM, which is arm64. So build the image on both:

```sh
ssh taito mkdir -p /tmp/mercenary-ci && scp tools/ci/Dockerfile taito:/tmp/mercenary-ci/
ssh taito docker build -t mercenary-ci:<date> /tmp/mercenary-ci

ssh almere mkdir -p /tmp/mercenary-ci && scp tools/ci/Dockerfile almere:/tmp/mercenary-ci/
ssh almere zsh -lc "\"docker --context colima-woodpecker \\
  build -t mercenary-ci:<date> /tmp/mercenary-ci\""
```

Then set the new tag in each `.woodpecker/*.yaml`. Keep Bun in step with `.github/workflows` and Playwright with `web/bun.lock`.
