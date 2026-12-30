tira_gpu_week(57
  baseline.cu
  task1_fused_norm_rope.cu
  task2_flash_attn.cu
  task3_fa4_poly.cu
  task4_flash_mla.cu
  task5_spec_tree.cu
  task6_mpk_megakernel.cu
  task7_stall_surgery.cu
  task8_capstone.cu)

tira_blackwell_cubin(w57_b300_fa4 sm_100a task3_b300_fa4.cu
  NO_SPILLS
  REQUIRE_PTX
    "tcgen05\\.alloc\\.cta_group::1"
    "tcgen05\\.mma\\.cta_group::1\\.kind::f16"
    "tcgen05\\.ld\\.sync\\.aligned"
    "tcgen05\\.st\\.sync\\.aligned"
    "tcgen05\\.dealloc\\.cta_group::1"
    "fma\\.rn\\.f32"
  REQUIRE_SASS
    "UTCHMMA"
    "LDTM"
    "STTM"
    "FFMA"
    "tmem"
  FORBID_SASS
    "MUFU\\.EX2")

add_dependencies(w57_test w57_b300_fa4)
