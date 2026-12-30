.intel_syntax noprefix
.text

// void w52_match_orders_asm(TopOfBook* book, const OrderEvent* events, size_t count)
//   rdi = TopOfBook* book
//   rsi = const OrderEvent* events
//   rdx = size_t count
//
// 100% branchless unified Buy/Sell top-of-book matching engine: zero data-dependent
// branches inside the per-order transition, achieving constant cycles on adversarial flow.
.p2align 5
.globl w52_match_orders_asm
.type w52_match_orders_asm, @function
w52_match_orders_asm:
    test    rdx, rdx
    jz      .Lempty

    push    rbx
    push    rbp
    push    r12
    push    r13
    push    r14
    push    r15
    sub     rsp, 40

    mov     [rsp + 0],  rdi           // save TopOfBook* book
    movabs  rax, 0x1fffffffffffffff   // kEmptyAskPrice = INT64_MAX / 4
    mov     [rsp + 8],  rax

    // End pointer: rbp = events + count * 32
    shl     rdx, 5
    lea     rbp, [rsi + rdx]

    // Keep hot BBO and primary counters in registers; infrequent counters on L1d stack
    mov     r8,  [rdi + 0]            // best_bid_px
    mov     r9,  [rdi + 8]            // best_bid_qty
    mov     r10, [rdi + 16]           // best_ask_px
    mov     r11, [rdi + 24]           // best_ask_qty
    mov     r12, [rdi + 32]           // filled_qty
    mov     rax, [rdi + 40]           // filled_trades
    mov     [rsp + 24], rax
    mov     r14, [rdi + 48]           // filled_value
    mov     rax, [rdi + 56]           // rested_orders
    mov     [rsp + 16], rax

.p2align 5
.Lloop:
    mov     rax, [rsi + 0]            // rax = ev.price
    mov     rbx, [rsi + 8]            // rbx = ev.qty

    // Select contra side: rcx = contra_px, r13 = contra_qty
    cmp     dword ptr [rsi + 16], 0   // ZF=1: Buy, ZF=0: Sell
    mov     rcx, r10                  // ask_px
    cmovne  rcx, r8                   // bid_px if Sell
    mov     r13, r11                  // ask_qty
    cmovne  r13, r9                   // bid_qty if Sell

    // exec_qty = cross ? min(qty, contra_qty) : 0 (zero branches, zero setcc)
    mov     rdi, rbx
    cmp     r13, rdi
    cmovl   rdi, r13                  // rdi = min(qty, contra_qty)
    xor     edx, edx
    mov     r15, rdi                  // candidate sell_exec
    cmp     rax, rcx                  // px vs contra_px
    cmovl   rdi, rdx                  // buy_exec = 0 if px < contra_px
    cmovg   r15, rdx                  // sell_exec = 0 if px > contra_px
    cmp     dword ptr [rsi + 16], 0
    cmovne  rdi, r15                  // rdi = active exec_qty

    // Update cumulative fill stats
    add     r12, rdi                  // filled_qty += exec_qty
    test    rdi, rdi
    setg    dl                        // dl = (exec_qty > 0), upper bytes of rdx are 0
    add     [rsp + 24], rdx           // filled_trades += (exec_qty > 0)
    imul    rcx, rdi                  // exec_qty * contra_px
    add     r14, rcx                  // filled_value += exec_qty * contra_px

    // Subtract exec_qty from contra side and reset sentinel price if emptied
    sub     r13, rdi                  // new contra_qty
    sub     rbx, rdi                  // rem = qty - exec_qty
    cmp     dword ptr [rsi + 16], 0
    cmove   r11, r13                  // Buy updates ask_qty
    cmovne  r9,  r13                  // Sell updates bid_qty

    mov     rdx, [rsp + 8]            // kEmptyAskPrice
    test    r11, r11
    cmove   r10, rdx                  // if ask_qty == 0: ask_px = kEmptyAskPrice
    xor     edx, edx
    test    r9, r9
    cmove   r8,  rdx                  // if bid_qty == 0: bid_px = 0

    // Unified branchless GTC resting on active own side (mask rem to 0 if IOC bit set)
    test    byte ptr [rsi + 20], 1
    cmovne  rbx, rdx                  // rbx = rest_qty

    // Select own side: rcx = own_px, r13 = own_qty
    cmp     dword ptr [rsi + 16], 0
    mov     rcx, r8
    cmovne  rcx, r10
    mov     r13, r9
    cmovne  r13, r11

    // Single compare computes buy_improve (>), sell_improve (<), and join (==)
    xor     edi, edi
    xor     r15d, r15d
    cmp     rax, rcx
    setg    dil                       // px > own_px
    setl    r15b                      // px < own_px
    sete    dl                        // px == own_px (rdx upper bytes already 0)
    cmp     dword ptr [rsi + 16], 0
    cmovne  edi, r15d                 // edi = price_better for active side

    // If own_qty == 0: force improve=1, join=0 (use mov, NOT xor, to preserve ZF!)
    mov     r15d, 1
    test    r13, r13
    cmove   edi, r15d
    mov     r15d, 0
    cmove   edx, r15d

    // If rest_qty == 0: force improve=0, join=0
    test    rbx, rbx
    cmove   edi, r15d
    cmove   edx, r15d

    // Apply join (own_qty += rest_qty)
    lea     r15, [r13 + rbx]
    test    edx, edx
    cmovne  r13, r15

    // Apply improve (own_px = px, own_qty = rest_qty)
    test    edi, edi
    cmovne  rcx, rax
    cmovne  r13, rbx

    // rested_orders += (join | improve)
    or      edx, edi
    add     [rsp + 16], rdx

    // Commit own side back to bid (r8,r9) or ask (r10,r11)
    cmp     dword ptr [rsi + 16], 0
    cmove   r8,  rcx
    cmove   r9,  r13
    cmovne  r10, rcx
    cmovne  r11, r13

    add     rsi, 32
    cmp     rsi, rbp
    jb      .Lloop

    // Store TopOfBook back to memory
    mov     rdi, [rsp + 0]
    mov     [rdi + 0],  r8
    mov     [rdi + 8],  r9
    mov     [rdi + 16], r10
    mov     [rdi + 24], r11
    mov     [rdi + 32], r12
    mov     rax, [rsp + 24]
    mov     [rdi + 40], rax
    mov     [rdi + 48], r14
    mov     rax, [rsp + 16]
    mov     [rdi + 56], rax

    add     rsp, 40
    pop     r15
    pop     r14
    pop     r13
    pop     r12
    pop     rbp
    pop     rbx
.Lempty:
    ret
.size w52_match_orders_asm, .-w52_match_orders_asm

.section .note.GNU-stack,"",@progbits
