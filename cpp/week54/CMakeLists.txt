tira_gpu_week(54
  baseline.cu
  task1_spills.cu
  task2_cache_policy.cu
  task3_marlin_dequant.cu
  task4_poly_exp2.cu
  task5_vec128.cu
  task6_redux.cu
  task7_uniform.cu
  task8_gpu_queue.cu)

tira_blackwell_cubin(w54_sm86_contract sm_86 contract_sm86.cu
  NO_SPILLS
  REQUIRE_PTX
    "ld\\.global\\.cg"
    "st\\.global\\.cs"
    "L2::256B"
    "lop3\\.b32"
    "prmt\\.b32"
    "sub\\.f16x2"
    "redux\\.sync\\.add"
    "redux\\.sync\\.max"
    "ld\\.acquire\\.gpu"
    "st\\.release\\.gpu"
    "nanosleep\\.u32"
  REQUIRE_SASS
    "LOP3"
    "PRMT"
    "HADD2"
    "REDUX\\.SUM"
    "REDUX\\.MAX"
    "LTC256B"
    "STG\\.E\\.EF"
    "ULDC"
    "NANOSLEEP"
  FORBID_SASS
    "\\bI2F\\b")

add_dependencies(w54_test w54_sm86_contract)
