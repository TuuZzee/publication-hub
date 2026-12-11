#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 0 || ! -t 0 || ! -t 2 ]]; then
  printf 'Run pnpm admin:reset-local in an interactive terminal.\n' >&2
  exit 1
fi

read -r -p 'Administrator email [admin@example.test]: ' admin_email
admin_email=${admin_email:-admin@example.test}
printf 'This replaces the local administrator and signs out their existing sessions. Posts are preserved.\n' >&2
read -r -p 'Continue? [y/N] ' confirm
case "$confirm" in
  y|Y|yes|YES) ;;
  *) printf 'Cancelled.\n' >&2; exit 0 ;;
esac

pnpm --filter '@publication-hub/api...' build

while true; do
  read -r -s -p 'New administrator password (15–128 characters): ' admin_password
  printf '\n' >&2
  read -r -s -p 'Confirm new password: ' password_confirmation
  printf '\n' >&2

  if [[ -n "$admin_password" && "$admin_password" == "$password_confirmation" ]]; then
    break
  fi
  printf 'Enter the same non-empty password at both prompts.\n' >&2
done

printf '%s\n' "$admin_password" |
  pnpm admin:bootstrap --email "$admin_email" --password-stdin --replace-local
