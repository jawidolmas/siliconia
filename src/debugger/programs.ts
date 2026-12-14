/**
 * Reference C programs for the debugger. Each one is valid C that native gcc also compiles
 * (print_int is a one-line helper there, see scripts/debugger_gcc_check.ts).
 * Their expected output and exit code are NOT written here by hand: they come from gcc, in expected.ts.
 * Callees come before callers because this compiler does not read prototypes yet.
 */
export interface RefCProgram { id: string; title: string; source: string }

export const REF_C_PROGRAMS: RefCProgram[] = [
  {
    id: "factorial",
    title: "Factorial by recursion",
    source: `int fact(int n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}

int main() {
  print_int(fact(10));
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "fibonacci",
    title: "First twelve Fibonacci numbers",
    source: `int main() {
  int a = 0;
  int b = 1;
  for (int i = 0; i < 12; i++) {
    print_int(a);
    putchar(32);
    int t = a + b;
    a = b;
    b = t;
  }
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "gcd-lcm",
    title: "GCD by Euclid, then LCM",
    source: `int gcd(int a, int b) {
  while (b != 0) {
    int t = a % b;
    a = b;
    b = t;
  }
  return a;
}

int main() {
  int g = gcd(1071, 462);
  print_int(g);
  putchar(32);
  print_int(1071 / g * 462);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "primes",
    title: "Count the primes below 100",
    source: `int is_prime(int n) {
  if (n < 2) return 0;
  for (int d = 2; d * d <= n; d++) {
    if (n % d == 0) return 0;
  }
  return 1;
}

int main() {
  int count = 0;
  for (int n = 2; n < 100; n++) {
    count += is_prime(n);
  }
  print_int(count);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "collatz",
    title: "Collatz steps for 27",
    source: `int collatz_steps(int n) {
  int steps = 0;
  while (n != 1) {
    if (n % 2 == 0) n = n / 2;
    else n = 3 * n + 1;
    steps++;
  }
  return steps;
}

int main() {
  print_int(collatz_steps(27));
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "digits",
    title: "Reverse the digits of 12345 and add them",
    source: `int main() {
  int n = 12345;
  int rev = 0;
  int sum = 0;
  while (n > 0) {
    int d = n % 10;
    rev = rev * 10 + d;
    sum += d;
    n /= 10;
  }
  print_int(rev);
  putchar(32);
  print_int(sum);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "modexp",
    title: "Modular exponentiation by squaring",
    source: `int modexp(int base, int e, int mod) {
  int result = 1;
  base = base % mod;
  while (e > 0) {
    if (e & 1) result = result * base % mod;
    base = base * base % mod;
    e = e >> 1;
  }
  return result;
}

int main() {
  print_int(modexp(2, 1000, 10007));
  putchar(32);
  print_int(modexp(3, 200, 10007));
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "bits",
    title: "Bit tricks: popcount, Gray code, masks",
    source: `int popcount(int x) {
  int c = 0;
  while (x != 0) {
    c += x & 1;
    x = x >> 1;
  }
  return c;
}

int main() {
  print_int(popcount(695));
  putchar(32);
  print_int(popcount(0xF0F0));
  putchar(32);
  print_int(100 ^ (100 >> 1));
  putchar(32);
  print_int(~0xFF & 0x1FF);
  putchar(32);
  print_int((1 << 20) | 5);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "table",
    title: "A 5 by 5 multiplication table",
    source: `int main() {
  for (int i = 1; i <= 5; i++) {
    for (int j = 1; j <= 5; j++) {
      print_int(i * j);
      if (j < 5) putchar(32);
    }
    putchar(10);
  }
  return 0;
}
`,
  },
  {
    id: "control-flow",
    title: "continue, break, short-circuit and an exit code",
    source: `int touch(int x) {
  print_int(x);
  putchar(32);
  return x;
}

int main() {
  int total = 0;
  for (int i = 1; i <= 20; i++) {
    if (i % 3 == 0) continue;
    total += i;
    if (total > 60) break;
  }
  print_int(total);
  putchar(10);
  int a = 0;
  int r1 = a && touch(1);
  int r2 = a || touch(2);
  int r3 = 1 && touch(3) || touch(4);
  putchar(10);
  print_int(r1);
  putchar(32);
  print_int(r2);
  putchar(32);
  print_int(r3);
  putchar(10);
  return total % 7;
}
`,
  },
];
