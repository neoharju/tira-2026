tira_gpu_week(55
  baseline.cu
  task1_mma_sync.cu
  task2_ldmatrix.cu
  task3_xor_swizzle.cu
  task4_cp_async_gemm.cu
  task5_fp8_gemm.cu
  task6_marlin_w4a16.cu
  task7_moe_grouped.cu
  task8_streamk.cu)

tira_blackwell_cubin(w55_sm86_contract sm_86 contract_sm86.cu
  NO_SPILLS
  REQUIRE_PTX
    "mma\\.sync\\.aligned\\.m16n8k16\\.row\\.col\\.f32\\.f16\\.f16\\.f32"
    "ldmatrix\\.sync\\.aligned\\.m8n8\\.x4\\.shared\\.b16"
    "ldmatrix\\.sync\\.aligned\\.m8n8\\.x4\\.trans\\.shared\\.b16"
    "cp\\.async\\.cg\\.shared\\.global"
    "cp\\.async\\.commit_group"
    "cp\\.async\\.wait_group"
  REQUIRE_SASS
    "HMMA\\.16816\\.F32"
    "LDSM\\.16\\.M88\\.4"
    "LDSM\\.16\\.MT88\\.4"
    "LDGSTS\\.E\\.BYPASS\\.128")

tira_blackwell_cubin(w55_sm89_contract sm_89 contract_sm89.cu
  NO_SPILLS
  REQUIRE_PTX
    "mma\\.sync\\.aligned\\.m16n8k32\\.row\\.col\\.f32\\.e4m3\\.e4m3\\.f32"
  REQUIRE_SASS
    "QMMA\\.16832\\.F32\\.E4M3\\.E4M3")

add_dependencies(w55_test w55_sm86_contract w55_sm89_contract)
