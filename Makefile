APPS := todo shop
export PATH := $(HOME)/.blood/bin:$(PATH)

.PHONY: all cli generate check test bench
all: generate check
	for a in $(APPS); do blood build $$a.server.main -o bin/$$a-server || exit 1; done

# Built from a copy, so generated code that doesn't compile can't stop you from fixing it.
cli:
	mkdir -p bin
	t=$$(mktemp -d) && cp packages/db-cli/*.blood $$t && (cd $$t && blood build db_cli.main -o $(CURDIR)/bin/htap); s=$$?; rm -rf $$t; exit $$s

generate: cli
	for a in $(APPS); do bin/htap generate apps/example-$$a || exit 1; done

check:
	blood check

test: all
	blood test
	npx tsc && npx vitest run
	packages/db-cli/evolve_test.sh

bench:
	blood build todo.bench.main -o bin/todo-bench
	rm -f bin/bench.log && bin/todo-bench bin/bench.log $(or $(ROWS),1000000)
