APPS := todo shop
export PATH := $(HOME)/.blood/bin:$(PATH)

.PHONY: all cli generate check test bench bench-sdk
all: generate check
	for a in $(APPS); do blood build $$a.main -o bin/$$a-server || exit 1; done

# Built from a copy, so generated code that doesn't compile can't stop you from fixing it.
cli:
	mkdir -p bin
	t=$$(mktemp -d) && cp -r packages/db-cli/. $$t && (cd $$t && blood build db_cli.main -o $(CURDIR)/bin/htap); s=$$?; rm -rf $$t; exit $$s

generate: cli
	for a in $(APPS); do bin/htap generate apps/example-$$a || exit 1; done

check:
	blood check

# Crash tests run the real server, which the test cache can't see change.
test: all
	blood build db_testing.main -o bin/db-testing
	BLOOD_NO_VERDICT_CACHE=1 blood test
	npx tsc
	for a in $(APPS); do bin/db-testing with-server bin/$$a-server npx vitest run apps/example-$$a || exit 1; done
	bin/db-testing evolve $(CURDIR)

bench:
	blood build todo.bench.main -o bin/todo-bench
	rm -f bin/bench.log && bin/todo-bench bin/bench.log --rows $(or $(ROWS),1000000)

bench-sdk: all
	blood build db_testing.main -o bin/db-testing
	bin/db-testing with-server bin/todo-server node apps/example-todo/test/bench.ts
