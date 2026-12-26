/**
 * Reference C programs for the debugger. Each one is valid C that native gcc also compiles
 * (print_int is a one-line helper there, see scripts/debugger_gcc_check.ts).
 * Their expected output and exit code are NOT written here by hand: they come from gcc, in expected.ts.
 * Written as valid C: callees before callers, or a prototype.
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
  {
    id: "arrays",
    title: "An array: fill, sum, maximum, print backwards",
    source: `int main() {
  int a[8];
  for (int i = 0; i < 8; i++) a[i] = i * i - 3 * i;
  int sum = 0;
  int max = a[0];
  for (int i = 0; i < 8; i++) {
    sum += a[i];
    if (a[i] > max) max = a[i];
  }
  print_int(sum);
  putchar(32);
  print_int(max);
  putchar(32);
  for (int i = 7; i >= 0; i--) {
    print_int(a[i]);
    putchar(32);
  }
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "bubble-sort",
    title: "Bubble sort with a pointer swap",
    source: `void swap(int *a, int *b) {
  int t = *a;
  *a = *b;
  *b = t;
}

void sort(int *v, int n) {
  for (int i = 0; i < n - 1; i++)
    for (int j = 0; j < n - 1 - i; j++)
      if (v[j] > v[j + 1]) swap(&v[j], &v[j + 1]);
}

int main() {
  int v[8] = {5, 2, 9, 1, 7, 3, 8, 4};
  sort(v, 8);
  for (int i = 0; i < 8; i++) {
    print_int(v[i]);
    putchar(32);
  }
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "pointer-chain",
    title: "Pointers to pointers",
    source: `int main() {
  int x = 10;
  int y = 20;
  int *p = &x;
  int *q = &y;
  int **pp = &p;
  **pp = **pp + 5;
  *pp = q;
  **pp = **pp * 2;
  print_int(x);
  putchar(32);
  print_int(y);
  putchar(32);
  print_int(*p);
  putchar(32);
  print_int(p == q);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "pointer-walk",
    title: "Walking an array with pointers, and pointer differences",
    source: `int main() {
  int a[6] = {10, 20, 30, 40, 50, 60};
  int *p = a;
  int *end = a + 6;
  int sum = 0;
  while (p != end) {
    sum += *p;
    p++;
  }
  print_int(sum);
  putchar(32);
  print_int(end - a);
  putchar(32);
  print_int(*(a + 2));
  putchar(32);
  print_int(&a[5] - &a[1]);
  putchar(32);
  char *s = "walk";
  char *t = s;
  while (*t) t++;
  print_int(t - s);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "strings",
    title: "Strings: length, copy, reverse, compare",
    source: `int length(char *s) {
  int n = 0;
  while (s[n] != 0) n++;
  return n;
}

void copy(char *dst, char *src) {
  while (*src) {
    *dst = *src;
    dst++;
    src++;
  }
  *dst = 0;
}

void reverse(char *s) {
  int i = 0;
  int j = length(s) - 1;
  while (i < j) {
    char t = s[i];
    s[i] = s[j];
    s[j] = t;
    i++;
    j--;
  }
}

int compare(char *a, char *b) {
  while (*a && *a == *b) {
    a++;
    b++;
  }
  return *a - *b;
}

int main() {
  char buf[32];
  copy(buf, "silicon");
  print_str(buf);
  putchar(32);
  print_int(length(buf));
  putchar(32);
  reverse(buf);
  print_str(buf);
  putchar(32);
  print_int(compare("abc", "abd") < 0);
  putchar(32);
  print_int(compare("same", "same"));
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "globals",
    title: "Globals, a global array and a table of strings",
    source: `int counter = 0;
int table[5] = {2, 3, 5, 7, 11};
char *names[3] = {"alpha", "beta", "gamma"};
int total;

void bump(int by) {
  counter += by;
  total = total + counter;
}

int main() {
  for (int i = 0; i < 5; i++) bump(table[i]);
  print_int(counter);
  putchar(32);
  print_int(total);
  putchar(10);
  for (int i = 0; i < 3; i++) {
    print_str(names[i]);
    putchar(32);
  }
  putchar(10);
  return counter % 10;
}
`,
  },
  {
    id: "sieve",
    title: "Sieve of Eratosthenes on a global char array",
    source: `char composite[100];

int main() {
  int count = 0;
  for (int i = 2; i < 100; i++) {
    if (composite[i] == 0) {
      count++;
      for (int j = i * 2; j < 100; j += i) composite[j] = 1;
    }
  }
  print_int(count);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "matrix",
    title: "3 by 3 matrix product on flat arrays",
    source: `int main() {
  int a[9] = {1, 2, 3, 4, 5, 6, 7, 8, 9};
  int b[9] = {9, 8, 7, 6, 5, 4, 3, 2, 1};
  int c[9];
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 3; j++) {
      int s = 0;
      for (int k = 0; k < 3; k++) s += a[i * 3 + k] * b[k * 3 + j];
      c[i * 3 + j] = s;
    }
  for (int i = 0; i < 9; i++) {
    print_int(c[i]);
    if (i % 3 == 2) putchar(10);
    else putchar(32);
  }
  return 0;
}
`,
  },
  {
    id: "binary-search",
    title: "Recursive binary search on an array parameter",
    source: `int search(int a[], int lo, int hi, int key) {
  if (lo > hi) return -1;
  int mid = lo + (hi - lo) / 2;
  if (a[mid] == key) return mid;
  if (a[mid] < key) return search(a, mid + 1, hi, key);
  return search(a, lo, mid - 1, key);
}

int main() {
  int a[10] = {1, 3, 5, 7, 9, 11, 13, 15, 17, 19};
  print_int(search(a, 0, 9, 13));
  putchar(32);
  print_int(search(a, 0, 9, 4));
  putchar(32);
  print_int(search(a, 0, 9, 1));
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "mutual-recursion",
    title: "Prototypes and mutual recursion",
    source: `int is_odd(int n);

int is_even(int n) {
  if (n == 0) return 1;
  return is_odd(n - 1);
}

int is_odd(int n) {
  if (n == 0) return 0;
  return is_even(n - 1);
}

int main() {
  print_int(is_even(10));
  putchar(32);
  print_int(is_odd(7));
  putchar(32);
  print_int(is_even(7));
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "heap-array",
    title: "A dynamic array from malloc",
    source: `int main() {
  int n = 10;
  int *a = malloc(n * sizeof(int));
  for (int i = 0; i < n; i++) a[i] = i * i;
  int sum = 0;
  for (int i = 0; i < n; i++) sum += a[i];
  print_int(sum);
  putchar(32);
  print_int(a[9]);
  putchar(10);
  free(a);
  return 0;
}
`,
  },
  {
    id: "heap-matrix",
    title: "A matrix as an array of row pointers",
    source: `int main() {
  int rows = 3;
  int cols = 4;
  int **m = malloc(rows * sizeof(int *));
  for (int i = 0; i < rows; i++) {
    m[i] = malloc(cols * sizeof(int));
    for (int j = 0; j < cols; j++) m[i][j] = i * cols + j;
  }
  int weighted = 0;
  for (int i = 0; i < rows; i++)
    for (int j = 0; j < cols; j++) weighted += m[i][j] * (i + 1);
  print_int(weighted);
  putchar(32);
  print_int(m[2][3]);
  putchar(10);
  for (int i = 0; i < rows; i++) free(m[i]);
  free(m);
  return 0;
}
`,
  },
  {
    id: "heap-strdup",
    title: "Duplicate a string on the heap and shout it",
    source: `int length(char *s) {
  int n = 0;
  while (s[n]) n++;
  return n;
}

char *duplicate(char *s) {
  int n = length(s);
  char *d = malloc(n + 1);
  for (int i = 0; i <= n; i++) d[i] = s[i];
  return d;
}

void shout(char *s) {
  while (*s) {
    if (*s >= 'a' && *s <= 'z') *s = *s - 32;
    s++;
  }
}

int main() {
  char *a = duplicate("heap memory");
  shout(a);
  print_str(a);
  putchar(32);
  print_int(length(a));
  putchar(10);
  free(a);
  return 0;
}
`,
  },
  {
    id: "heap-grow",
    title: "A vector that doubles: allocate, copy, free the old one",
    source: `int main() {
  int cap = 2;
  int len = 0;
  int *v = malloc(cap * sizeof(int));
  for (int i = 1; i <= 20; i++) {
    if (len == cap) {
      int *bigger = malloc(cap * 2 * sizeof(int));
      for (int j = 0; j < len; j++) bigger[j] = v[j];
      free(v);
      v = bigger;
      cap = cap * 2;
    }
    v[len] = i * 3;
    len++;
  }
  int sum = 0;
  for (int i = 0; i < len; i++) sum += v[i];
  print_int(len);
  putchar(32);
  print_int(cap);
  putchar(32);
  print_int(sum);
  putchar(10);
  free(v);
  return 0;
}
`,
  },
  {
    id: "heap-calloc",
    title: "calloc starts at zero; two small blocks side by side",
    source: `int main() {
  int *z = calloc(8, sizeof(int));
  int zeros = 0;
  for (int i = 0; i < 8; i++) if (z[i] == 0) zeros++;
  z[3] = 7;
  int total = 0;
  for (int i = 0; i < 8; i++) total += z[i];
  print_int(zeros);
  putchar(32);
  print_int(total);
  putchar(10);
  free(z);
  int *a = malloc(4);
  int *b = malloc(4);
  *a = 5;
  *b = 6;
  print_int(*a + *b);
  putchar(10);
  free(a);
  free(b);
  return 0;
}
`,
  },
  {
    id: "heap-reuse",
    title: "Four hundred malloc and free pairs of 1000 bytes: the heap is reused",
    source: `int main() {
  int sum = 0;
  for (int i = 0; i < 400; i++) {
    int *p = malloc(1000);
    p[0] = i;
    p[249] = i * 2;
    sum += p[0] + p[249];
    free(p);
  }
  print_int(sum);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "struct-fields",
    title: "Struct members, padding, nesting and copying",
    source: `struct Point { int x; int y; };
struct Box { char tag; struct Point min; struct Point max; char name[6]; };
struct Box g = {'a', {1, 2}, {3, 4}, "box"};
int area(struct Box *b) {
  return (b->max.x - b->min.x) * (b->max.y - b->min.y);
}
int main() {
  struct Box c = g;
  c.max.x = 11;
  c.tag++;
  print_int(area(&g));
  putchar(32);
  print_int(area(&c));
  putchar(32);
  putchar(c.tag);
  print_str(c.name);
  putchar(32);
  g = c;
  print_int(g.max.x + sizeof(struct Point) + sizeof(struct Box));
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "struct-array",
    title: "An array of structs, sorted by swapping whole structs",
    source: `struct Item { char id; int weight; };
int main() {
  struct Item items[4] = {{'d', 40}, {'b', 20}, {'c', 30}, {'a', 10}};
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 3 - i; j++)
      if (items[j].weight > items[j + 1].weight) {
        struct Item t = items[j];
        items[j] = items[j + 1];
        items[j + 1] = t;
      }
  struct Item *end = items + 4;
  for (struct Item *p = items; p < end; p++) putchar(p->id);
  putchar(32);
  print_int(end - items);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "struct-list",
    title: "A linked list built, reversed and freed",
    source: `struct Node { int value; struct Node *next; };
struct Node *push(struct Node *head, int value) {
  struct Node *n = malloc(sizeof(struct Node));
  n->value = value;
  n->next = head;
  return n;
}
struct Node *reverse(struct Node *head) {
  struct Node *done = NULL;
  while (head) {
    struct Node *next = head->next;
    head->next = done;
    done = head;
    head = next;
  }
  return done;
}
int main() {
  struct Node *head = NULL;
  for (int i = 1; i <= 5; i++) head = push(head, i * i);
  head = reverse(head);
  while (head) {
    struct Node *next = head->next;
    print_int(head->value);
    putchar(32);
    free(head);
    head = next;
  }
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "struct-tree",
    title: "A binary search tree inserted into and walked in order",
    source: `struct Tree { int key; struct Tree *left; struct Tree *right; };
struct Tree *insert(struct Tree *t, int key) {
  if (!t) {
    t = calloc(1, sizeof(struct Tree));
    t->key = key;
  } else if (key < t->key) t->left = insert(t->left, key);
  else t->right = insert(t->right, key);
  return t;
}
void walk(struct Tree *t) {
  if (!t) return;
  walk(t->left);
  print_int(t->key);
  putchar(32);
  walk(t->right);
  free(t);
}
int main() {
  int keys[7] = {50, 30, 70, 20, 40, 60, 80};
  struct Tree *root = NULL;
  for (int i = 0; i < 7; i++) root = insert(root, keys[i]);
  walk(root);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "int-unsigned",
    title: "Unsigned wrap-around, division, shifts and comparisons",
    source: `unsigned hash(char *s) {
  unsigned h = 2166136261u;
  while (*s) {
    h ^= (unsigned char)*s++;
    h *= 16777619u;
  }
  return h;
}
int main() {
  unsigned a = 0;
  a--;
  print_uint(a);
  putchar(32);
  print_uint(a / 3);
  putchar(32);
  print_uint(a % 10);
  putchar(32);
  a >>= 28;
  print_uint(a);
  putchar(32);
  int neg = -8;
  print_int((neg >> 1) + (-1 < 1u) + (sizeof(int) > -1));
  putchar(32);
  print_uint(hash("siliconia"));
  putchar(32);
  print_uint(0xffffffff >> 4);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "int-narrow",
    title: "char and short, signed and unsigned: truncation and promotion",
    source: `struct Pixel { unsigned char r; unsigned char g; unsigned char b; short depth; };
unsigned short g[3] = {65535, 1, 2};
short sum(short a, unsigned char b) { return a + b; }
int main() {
  unsigned char c = 250;
  c += 10;
  short s = 32767;
  s++;
  unsigned short u = 0;
  --u;
  print_int(c);
  putchar(32);
  print_int(s);
  putchar(32);
  print_int(u);
  putchar(32);
  print_int(sum(30000, 300) + sum(32760, 10));
  putchar(32);
  struct Pixel p = {255, 128, 0, -5};
  struct Pixel q = p;
  print_int(q.r + q.g + q.b + q.depth + g[0] + g[1]);
  putchar(32);
  signed char t = (signed char)200;
  long big = 100000L;
  print_int(t);
  putchar(32);
  print_int(big * 3);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "heap-realloc",
    title: "A growing array with realloc",
    source: `int main() {
  int *a = NULL;
  int cap = 0;
  int n = 0;
  for (int i = 0; i < 20; i++) {
    if (n == cap) {
      if (cap) cap *= 2;
      else cap = 2;
      a = realloc(a, cap * sizeof(int));
    }
    a[n++] = i * i;
  }
  int sum = 0;
  for (int i = 0; i < n; i++) sum += a[i];
  print_int(sum);
  putchar(32);
  print_int(cap);
  putchar(32);
  a = realloc(a, 3 * sizeof(int));
  print_int(a[0] + a[1] + a[2]);
  putchar(10);
  free(a);
  return 0;
}
`,
  },
];

/** C++ reference programs, checked against native g++ in the same way. */
export const REF_CPP_PROGRAMS: { id: string; title: string; source: string }[] = [
  {
    id: "cpp-references",
    title: "C++: references and swap",
    source: `void swap(int &a, int &b) {
  int t = a;
  a = b;
  b = t;
}

int main() {
  int x = 3;
  int y = 9;
  swap(x, y);
  int &r = x;
  r += 1;
  print_int(x);
  putchar(32);
  print_int(y);
  putchar(10);
  return r;
}
`,
  },
  {
    id: "cpp-bool",
    title: "C++: bool and nullptr",
    source: `bool isEven(int n) {
  return n % 2 == 0;
}

int main() {
  bool seen = false;
  bool big = 500;
  int *p = nullptr;
  for (int i = 1; i <= 5; i++) {
    if (isEven(i)) seen = true;
  }
  print_int(seen);
  print_int(big);
  print_int(p == nullptr);
  print_int(sizeof(bool));
  print_int(seen + big + true);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "cpp-new-delete",
    title: "C++: new and delete",
    source: `int main() {
  int *one = new int(41);
  int n = 6;
  int *many = new int[n];
  int *zeros = new int[3]();
  for (int i = 0; i < n; i++) many[i] = i * i;
  *one += 1;
  print_int(*one);
  putchar(32);
  print_int(many[n - 1] + zeros[2]);
  putchar(10);
  delete one;
  delete[] many;
  delete[] zeros;
  return 0;
}
`,
  },
  {
    id: "cpp-list",
    title: "C++: a linked list with new",
    source: `struct Node {
  int value;
  Node *next;
};

void push(Node *&head, int value) {
  Node *n = new Node;
  n->value = value;
  n->next = head;
  head = n;
}

int main() {
  Node *head = nullptr;
  for (int i = 1; i <= 4; i++) push(head, i);
  int sum = 0;
  while (head != nullptr) {
    Node *old = head;
    sum = sum * 10 + old->value;
    head = old->next;
    delete old;
  }
  print_int(sum);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "cpp-struct-ref",
    title: "C++: passing a struct by reference",
    source: `struct Point {
  int x;
  int y;
};

void move(Point &p, const int &dx) {
  p.x += dx;
  p.y -= dx;
}

int main() {
  Point a = {10, 20};
  Point *b = new Point(a);
  int step = 3;
  move(a, step);
  move(*b, step);
  move(*b, step);
  print_int(a.x * 100 + a.y);
  putchar(32);
  print_int(b->x * 100 + b->y);
  putchar(10);
  delete b;
  return 0;
}
`,
  },
  {
    id: "cpp-dynamic-array",
    title: "C++: growing an array",
    source: `void grow(int *&data, int &capacity) {
  int *bigger = new int[capacity * 2]();
  for (int i = 0; i < capacity; i++) bigger[i] = data[i];
  delete[] data;
  data = bigger;
  capacity *= 2;
}

int main() {
  int capacity = 2;
  int used = 0;
  int *data = new int[capacity]();
  for (int i = 1; i <= 7; i++) {
    if (used == capacity) grow(data, capacity);
    data[used++] = i;
  }
  int sum = 0;
  for (int i = 0; i < used; i++) sum += data[i];
  print_int(sum);
  putchar(32);
  print_int(capacity);
  putchar(10);
  delete[] data;
  return 0;
}
`,
  },
  {
    id: "cpp-counter",
    title: "C++: a class with private data",
    source: `class Counter {
  int count;
  int step;
  void bump() { count += step; }
public:
  Counter(int s) : count(0), step(s) {}
  void tick(int times) {
    for (int i = 0; i < times; i++) bump();
  }
  int get() const { return this->count; }
};

int main() {
  Counter a(2);
  Counter *b = new Counter(5);
  a.tick(3);
  b->tick(4);
  int sum = a.get() + b->get();
  print_int(sum);
  putchar(10);
  delete b;
  return 0;
}
`,
  },
  {
    id: "cpp-destructor-order",
    title: "C++: when destructors run",
    source: `class Tag {
  int id;
public:
  Tag(int n) : id(n) { putchar('+'); print_int(id); }
  ~Tag() { putchar('-'); print_int(id); }
  int get() { return id; }
};

int work() {
  Tag outer(1);
  for (int i = 2; i <= 5; i++) {
    Tag inner(i);
    if (i == 3) continue;
    if (i == 4) break;
  }
  Tag last(9);
  return last.get() + outer.get();
}

int main() {
  int r = work();
  putchar(32);
  print_int(r);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "cpp-owning-stack",
    title: "C++: a class that owns memory",
    source: `class Stack {
  int *data;
  int size;
public:
  Stack() : data(new int[4]), size(0) {}
  ~Stack() { delete[] data; }
  bool push(int v) {
    if (size == 4) return false;
    data[size++] = v;
    return true;
  }
  int pop() { return data[--size]; }
  bool empty() const { return size == 0; }
};

int main() {
  Stack s;
  for (int i = 1; i <= 6; i++) s.push(i * i);
  int sum = 0;
  while (!s.empty()) sum = sum * 3 + s.pop();
  print_int(sum);
  putchar(10);
  return 0;
}
`,
  },
  {
    id: "cpp-members-and-arrays",
    title: "C++: members and arrays of objects",
    source: `struct Part {
  int n;
  Part() : n(7) { putchar('p'); }
  ~Part() { putchar('q'); }
};

struct Box {
  Part parts[2];
  int extra;
  Box() : extra(1) { putchar('b'); }
  ~Box() { putchar('d'); }
  int total() { return parts[0].n + parts[1].n + extra; }
};

int main() {
  Box one;
  Box *many = new Box[2];
  print_int(one.total() + many[1].total());
  delete[] many;
  putchar(10);
  return 0;
}
`,
  },
];
