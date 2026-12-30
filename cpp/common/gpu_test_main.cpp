// The main function of the test programs of Part VI: it prints the name of the GPU,
// runs doctest, fails if a --test-case filter matches zero tests, and checks for
// stray asynchronous CUDA errors before exiting.
// It also uses the GPU if the tests don't, because compute-sanitizer hides a failed test of a program that never does.
#define DOCTEST_CONFIG_IMPLEMENT
#include <cuda_runtime.h>
#include <doctest/doctest.h>

#include <cstdio>
#include <print>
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
    cudaError_t err = cudaSetDevice(0);
    cudaDeviceProp properties{};
    if (err == cudaSuccess) err = cudaGetDeviceProperties(&properties, 0);
    if (err != cudaSuccess) {
        std::println(stderr,
                     "This computer has no NVIDIA GPU, or its driver is too old for this version of CUDA ({}). "
                     "Run nvidia-smi.",
                     cudaGetErrorString(err));
        return 1;
    }
    std::println("{} (compute capability {}.{})", properties.name, properties.major, properties.minor);

    doctest::Context context;
    context.applyCommandLine(argc, argv);
    const int result = context.run();
    if (context.shouldExit()) return result;
    if (result == 0 && g_ran_tests && g_matched_tests == 0 && has_test_case_filter(argc, argv)) {
        std::println(stderr, "error: test-case filter matched 0 test cases");
        return 1;
    }
    const cudaError_t sync_err = cudaDeviceSynchronize();
    const cudaError_t last_err = cudaGetLastError();
    const cudaError_t cuda_err = sync_err != cudaSuccess ? sync_err : last_err;
    if (cuda_err != cudaSuccess) {
        std::println(stderr, "CUDA error after tests: {}", cudaGetErrorString(cuda_err));
        return result != 0 ? result : 1;
    }
    return result;
}
