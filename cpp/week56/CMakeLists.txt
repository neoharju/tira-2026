tira_gpu_week(56
  baseline.cu
  task1_mbarrier_ring.cu
  task2_warp_spec_gemm.cu
  task3_nvfp4_sim.cu
  task4_deepgemm_promo.cu
  task5_tma_model.cu
  task6_tmem_model.cu
  task7_nvfp4_model.cu
  task8_pdl_model.cu)

tira_blackwell_cubin(w56_b300_tma sm_100a task5_b300_tma.cu
  NO_SPILLS
  REQUIRE_PTX
    "elect\\.sync"
    "cp\\.async\\.bulk\\.tensor\\.2d"
    "mbarrier\\.arrive\\.expect_tx"
    "mbarrier\\.try_wait\\.parity"
  REQUIRE_SASS
    "ELECT"
    "UTMALDG\\.2D"
    "SYNCS\\.ARRIVE\\.TRANS64"
    "SYNCS\\.PHASECHK\\.TRANS64")

tira_blackwell_cubin(w56_b300_tcgen05 sm_100a task6_b300_tcgen05.cu
  NO_SPILLS
  REQUIRE_PTX
    "tcgen05\\.alloc\\.cta_group::1"
    "tcgen05\\.mma\\.cta_group::1\\.kind::f16"
    "tcgen05\\.commit\\.cta_group::1"
    "tcgen05\\.ld\\.sync\\.aligned"
    "tcgen05\\.dealloc\\.cta_group::1"
  REQUIRE_SASS
    "UTCHMMA"
    "UTCBAR"
    "LDTM"
    "tmem")

tira_blackwell_cubin(w56_b300_nvfp4 sm_103a task7_b300_nvfp4.cu
  NO_SPILLS
  REQUIRE_PTX
    "cvt\\.rn\\.satfinite\\.e2m1x2\\.f32"
    "tcgen05\\.alloc\\.cta_group::2"
    "tcgen05\\.mma\\.cta_group::2\\.kind::mxf4nvf4\\.block_scale\\.block16"
    "tcgen05\\.mma\\.cta_group::2\\.kind::mxf4nvf4\\.block_scale\\.block32"
    "tcgen05\\.commit\\.cta_group::2"
  REQUIRE_SASS
    "F2FP\\.SATFINITE\\.E2M1"
    "UTCOMMA\\.2CTA\\.BLOCK16"
    "UTCOMMA\\.2CTA "
    "UTCBAR\\.2CTA"
    "LDTM")

tira_blackwell_cubin(w56_b300_pdl sm_100a task8_b300_pdl.cu
  NO_SPILLS
  REQUIRE_PTX
    "griddepcontrol\\.launch_dependents"
    "griddepcontrol\\.wait"
  REQUIRE_SASS
    "PREEXIT"
    "ACQBULK")

add_dependencies(w56_test w56_b300_tma w56_b300_tcgen05 w56_b300_nvfp4 w56_b300_pdl)
