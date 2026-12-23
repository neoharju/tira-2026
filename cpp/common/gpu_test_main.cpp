// The main function of the test programs of Part VI: it prints the name of the GPU, and then doctest runs the test cases.
// It also uses the GPU if the tests don't, because compute-sanitizer hides a failed test of a program that never does.
#define DOCTEST_CONFIG_IMPLEMENT
#include <cuda_runtime.h>
#include <doctest/doctest.h>

#include <print>

int main(int argc, char** argv) {
    cudaDeviceProp properties;
    if (cudaSetDevice(0) != cudaSuccess || cudaGetDeviceProperties(&properties, 0) != cudaSuccess) {
        std::println("This computer has no NVIDIA GPU, or its driver is too old for this version of CUDA. Run nvidia-smi.");
        return 1;
    }
    std::println("{} (compute capability {}.{})", properties.name, properties.major, properties.minor);
    return doctest::Context(argc, argv).run();
}
