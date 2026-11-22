#!/usr/bin/env bash

launch_preflight_die() {
  echo "$1" >&2
  exit 1
}

launch_preflight_require_command() {
  local cmd="${1:-}"
  local label="${2:-$cmd}"
  if [[ -z "$cmd" ]]; then
    launch_preflight_die "launch-preflight: missing command name"
  fi
  if ! command -v "$cmd" >/dev/null 2>&1; then
    launch_preflight_die "launch-preflight: ${label} not found in PATH"
  fi
}

# Load repo-root .env.local into the environment without clobbering explicit values.
#
# `dispatch-agents` SKILL.md documents `.env.local` as the source for
# AGENT_BRIDGE_REMOTE_URL / AGENT_BRIDGE_REMOTE_TOKEN, but nothing ever read it:
# the launchers only checked whether the variables were already exported, and a
# non-interactive shell exports nothing. So `--remote-vm` failed the preflight on
# a correctly-configured repo, and the documented canonical path never ran.
#
# Values already present in the environment win, so an explicit
# `AGENT_BRIDGE_REMOTE_URL=... bash scripts/launch-codex.sh` still overrides the file.
launch_preflight_load_env_local() {
  local root="${1:-}"
  [[ -n "$root" ]] || return 0
  local env_file="${root%/}/.env.local"
  [[ -f "$env_file" ]] || return 0

  local -a preset_names=() preset_values=()
  local name
  while IFS= read -r name; do
    [[ -n "$name" ]] || continue
    if [[ -n "${!name+x}" ]]; then
      preset_names+=("$name")
      preset_values+=("${!name}")
    fi
  done < <(sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p' "$env_file")

  set -a
  # shellcheck disable=SC1090
  source "$env_file"
  set +a

  local i
  for i in "${!preset_names[@]}"; do
    export "${preset_names[$i]}=${preset_values[$i]}"
  done
}

launch_preflight_require_env() {
  local name="${1:-}"
  local hint="${2:-}"
  if [[ -z "$name" ]]; then
    launch_preflight_die "launch-preflight: missing env name"
  fi
  if [[ -n "${!name:-}" ]]; then
    return 0
  fi
  if [[ -n "$hint" ]]; then
    launch_preflight_die "launch-preflight: ${name} is required. ${hint}"
  fi
  launch_preflight_die "launch-preflight: ${name} is required"
}

launch_preflight_require_file() {
  local path="${1:-}"
  local hint="${2:-}"
  if [[ -z "$path" ]]; then
    launch_preflight_die "launch-preflight: missing file path"
  fi
  if [[ -r "$path" ]]; then
    return 0
  fi
  if [[ -n "$hint" ]]; then
    launch_preflight_die "launch-preflight: missing file ${path}. ${hint}"
  fi
  launch_preflight_die "launch-preflight: missing file ${path}"
}

launch_preflight_require_env_or_file() {
  local env_name="${1:-}"
  local file_path="${2:-}"
  local hint="${3:-}"
  if [[ -n "${env_name}" && -n "${!env_name:-}" ]]; then
    return 0
  fi
  if [[ -n "$file_path" && -r "$file_path" ]]; then
    return 0
  fi
  if [[ -n "$hint" ]]; then
    launch_preflight_die \
      "launch-preflight: ${env_name} or ${file_path} is required. ${hint}"
  fi
  launch_preflight_die "launch-preflight: ${env_name} or ${file_path} is required"
}
