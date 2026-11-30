/** Reference RV32I programs with hand-derived expected results. Memory keys are word indexes. */
export interface RefProgram {
  id: string;
  title: string;
  source: string;
  regs: Record<number, number>;
  mem?: Record<number, number>;
}

export const REF_PROGRAMS: RefProgram[] = [
  {
    id: "sum-1-10",
    title: "Sum 1 to 10",
    source: `li x1, 0
li x2, 1
li x3, 11
loop: add x1, x1, x2
addi x2, x2, 1
bne x2, x3, loop`,
    regs: { 1: 55, 2: 11, 3: 11 },
  },
  {
    id: "factorial-5",
    title: "Factorial of 5 by repeated addition",
    source: `li x1, 1
li x2, 5
outer: li x3, 0
mv x4, x2
inner: add x3, x3, x1
addi x4, x4, -1
bne x4, x0, inner
mv x1, x3
addi x2, x2, -1
bne x2, x0, outer`,
    regs: { 1: 120, 2: 0 },
  },
  {
    id: "fibonacci-10",
    title: "Fibonacci, ten steps",
    source: `li x1, 0
li x2, 1
li x3, 10
loop: add x4, x1, x2
mv x1, x2
mv x2, x4
addi x3, x3, -1
bne x3, x0, loop`,
    regs: { 1: 55, 2: 89, 3: 0 },
  },
  {
    id: "array-sum",
    title: "Store four words, then sum them",
    source: `li x1, 3
sw x1, 0(x0)
li x1, 5
sw x1, 4(x0)
li x1, 7
sw x1, 8(x0)
li x1, 9
sw x1, 12(x0)
li x2, 0
li x3, 0
li x4, 16
loop: lw x5, 0(x3)
add x2, x2, x5
addi x3, x3, 4
bne x3, x4, loop`,
    regs: { 2: 24, 3: 16, 5: 9 },
    mem: { 0: 3, 1: 5, 2: 7, 3: 9 },
  },
  {
    id: "array-max",
    title: "Maximum of three words",
    source: `li x1, 4
sw x1, 0(x0)
li x1, 9
sw x1, 4(x0)
li x1, 2
sw x1, 8(x0)
lw x1, 0(x0)
li x3, 4
li x4, 12
loop: lw x5, 0(x3)
bge x1, x5, skip
mv x1, x5
skip: addi x3, x3, 4
bne x3, x4, loop`,
    regs: { 1: 9, 3: 12, 5: 2 },
    mem: { 0: 4, 1: 9, 2: 2 },
  },
  {
    id: "bitwise",
    title: "Logic, shifts and subtract",
    source: `li x1, 240
li x2, 60
and x3, x1, x2
or x4, x1, x2
xor x5, x1, x2
slli x6, x2, 2
srli x7, x1, 4
sub x8, x1, x2`,
    regs: { 3: 48, 4: 252, 5: 204, 6: 240, 7: 15, 8: 180 },
  },
  {
    id: "signed-compare",
    title: "Signed vs unsigned compare, arithmetic shift",
    source: `li x1, -5
li x2, 3
slt x3, x1, x2
sltu x4, x1, x2
blt x1, x2, less
li x5, 2
j end
less: li x5, 1
end: srai x7, x1, 1
srli x8, x1, 28`,
    regs: { 3: 1, 4: 0, 5: 1, 7: -3, 8: 15 },
  },
  {
    id: "popcount-695",
    title: "Count set bits of 695",
    source: `li x1, 695
li x2, 0
loop: andi x3, x1, 1
add x2, x2, x3
srli x1, x1, 1
bne x1, x0, loop`,
    regs: { 1: 0, 2: 7 },
  },
  {
    id: "gcd-48-18",
    title: "GCD of 48 and 18 by subtraction",
    source: `li x1, 48
li x2, 18
loop: beq x1, x2, done
blt x1, x2, less
sub x1, x1, x2
j loop
less: sub x2, x2, x1
j loop
done: sw x1, 0(x0)`,
    regs: { 1: 6, 2: 6 },
    mem: { 0: 6 },
  },
  {
    id: "lui-jal",
    title: "Build 0x12345678, jump over an instruction",
    source: `lui x1, 0x12345
addi x1, x1, 0x678
jal x5, end
addi x2, x0, 99
end: addi x3, x0, 1`,
    regs: { 1: 0x12345678, 2: 0, 3: 1, 5: 12 },
  },
];
