// The main function of every test program: doctest runs the test cases, and
// fails if a --test-case filter matches zero test cases.
#define DOCTEST_CONFIG_IMPLEMENT
#include <doctest/doctest.h>

#include <cstdio>
#include <string_view>

namespace {

bool g_ran_tests = false;
unsigned g_matched_tests = 0;

struct NonEmptyListener : doctest::IReporter {
    explicit NonEmptyListener(const doctest::ContextOptions&) {}
    void report_query(const doctest::QueryData&) override {}
    void test_run_start() override {
        g_ran_tests = true;
        g_matched_tests = 0;
    }
    void test_run_end(const doctest::TestRunStats& stats) override {
        g_matched_tests = stats.numTestCasesPassingFilters;
    }
    void test_case_start(const doctest::TestCaseData&) override {}
    void test_case_reenter(const doctest::TestCaseData&) override {}
    void test_case_end(const doctest::CurrentTestCaseStats&) override {}
    void test_case_exception(const doctest::TestCaseException&) override {}
    void subcase_start(const doctest::SubcaseSignature&) override {}
    void subcase_end() override {}
    void log_assert(const doctest::AssertData&) override {}
    void log_message(const doctest::MessageData&) override {}
    void test_case_skipped(const doctest::TestCaseData&) override {}
};

REGISTER_LISTENER("tira_nonempty", 1, NonEmptyListener);

bool has_test_case_filter(int argc, char** argv) {
    for (int i = 1; i < argc; ++i) {
        const std::string_view arg(argv[i]);
        if (arg == "-tc" || arg == "--test-case" || arg == "-dt-tc" || arg == "--dt-test-case" ||
            arg.starts_with("-tc=") || arg.starts_with("--test-case=") ||
            arg.starts_with("-dt-tc=") || arg.starts_with("--dt-test-case=")) {
            return true;
        }
    }
    return false;
}

}  // namespace

int main(int argc, char** argv) {
    doctest::Context context;
    context.applyCommandLine(argc, argv);
    const int result = context.run();
    if (context.shouldExit()) return result;
    if (result == 0 && g_ran_tests && g_matched_tests == 0 && has_test_case_filter(argc, argv)) {
        std::fprintf(stderr, "error: test-case filter matched 0 test cases\n");
        return 1;
    }
    return result;
}
