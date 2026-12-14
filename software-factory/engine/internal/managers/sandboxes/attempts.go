package sandboxes

import (
	"cmp"
	"maps"
	"slices"
)

// addAttempt añade a total, lo de los intentos anteriores de un Run, lo del intento last. Un
// intento sin Status no ha dejado result.json y no aporta nada.
func addAttempt(total, last RunResult) RunResult {
	switch {
	case total.Status == "":
		return last
	case last.Status == "":
		return total
	}
	// Los commits de un intento cortado se quedan en el worktree: quien los comprueba los necesita
	// todos, desde donde empezó el primero.
	last.GitCommit = cmp.Or(total.GitCommit, last.GitCommit)
	last.GitCommitEnd = cmp.Or(last.GitCommitEnd, total.GitCommitEnd)
	last.Commits = slices.Concat(total.Commits, last.Commits)
	last.DurationMs += total.DurationMs
	last.AgentDurationMs = add(total.AgentDurationMs, last.AgentDurationMs)
	last.DurationAPIMs = add(total.DurationAPIMs, last.DurationAPIMs)
	last.Turns = add(total.Turns, last.Turns)
	last.CostUSD = add(total.CostUSD, last.CostUSD)
	last.PermissionDenials = add(total.PermissionDenials, last.PermissionDenials)
	last.AgentSubagents = add(total.AgentSubagents, last.AgentSubagents)
	last.Tokens = addTokens(total.Tokens, last.Tokens)
	last.Models = addModels(total.Models, last.Models)
	return last
}

// add suma dos datos que puede que no se sepan (nil): con uno solo, ese.
func add[T int | int64 | float64](a, b *T) *T {
	switch {
	case a == nil:
		return b
	case b == nil:
		return a
	}
	sum := *a + *b
	return &sum
}

func addTokens(a, b *Tokens) *Tokens {
	switch {
	case a == nil:
		return b
	case b == nil:
		return a
	}
	sum := sumTokens(*a, *b)
	return &sum
}

func sumTokens(a, b Tokens) Tokens {
	return Tokens{
		Input:      a.Input + b.Input,
		Output:     a.Output + b.Output,
		CacheRead:  a.CacheRead + b.CacheRead,
		CacheWrite: a.CacheWrite + b.CacheWrite,
		Reasoning:  add(a.Reasoning, b.Reasoning),
	}
}

// addModels suma modelo a modelo, sin cambiar a ni b.
func addModels(a, b map[string]ModelUsage) map[string]ModelUsage {
	if a == nil {
		return b
	}
	sum := maps.Clone(a)
	for name, use := range b {
		if before, ok := sum[name]; ok {
			use = ModelUsage{Tokens: sumTokens(before.Tokens, use.Tokens), CostUSD: add(before.CostUSD, use.CostUSD)}
		}
		sum[name] = use
	}
	return sum
}
