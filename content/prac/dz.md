# Задание 1. Сортировки(простыми вставками и быстрая)

``` c

#include <stdio.h>
#include <stdlib.h>

#define MAX_SIZE 100
#define EXAMPLES_COUNT 6
#define EXAMPLES_SIZE 10



// Обмен двух элементов массива
void swap(int a[], int i, int j) {
    int t = a[i];
    a[i] = a[j];
    a[j] = t;
}

// должен ли x стоять раньше y, 1 - возрастание, 2 - по убыванию
int before(int x, int y, int type) {
    if (type == 1) {
        return x < y;
    }
    return x > y;
}

int skip_line() {
    int c;
    int empty = 1;
    while ((c = getchar()) != '\n' && c != EOF) {
        if (c != ' ' && c != '\t') {
            empty = 0;
        }
    }
    return empty;   
}

void copy_array(const int a[], int b[], int n) {
    for (int i = 0; i < n; i++) {
        b[i] = a[i];
    }
}

void print_array(const int a[], int n) {
    for (int i = 0; i < n; i++) {
        printf("%d ", a[i]);
    }
    printf("\n");
}

// Печать состояния
void print_state(const int a[], int n, int comparisons, int moves) {
    printf("    Текущий массив: ");
    print_array(a, n);
    printf("    Сравнений: %d, перемещений: %d\n\n", comparisons, moves);
}


// Печать режима работы
void print_mode(int mode) {
    if (mode == 2) {
        printf("Режим работы: тестовый\n\n");
    } else {
        printf("Режим работы: обычный\n");
    }
}

// Ввод одного целого числа из диапазона [min, max] с проверкой
int input_int(const char *prompt, int min, int max) {
    int value;
    int res;

    while (1) {
        printf("%s", prompt);
        res = scanf("%d", &value);

        if (res == 1) {
            if (skip_line() == 0) { // после числа в строке есть что-то лишнее
                printf("Ошибка: нужно ввести одно целое число.\n");
            } else if (value < min || value > max) {
                printf("Ошибка: число должно быть от %d до %d.\n", min, max);
            } else {
                return value;
            }
        } else {
            printf("Ошибка: нужно ввести целое число.\n");
            skip_line();
        }
    }
}

// Ввод массива с клавиатуры (лишние числа в строке отбрасываются)
void input_array(int a[], int n) {
    int ok = 0;

    while (ok == 0) {
        printf("Введите %d целых чисел через пробел >>> ", n);
        ok = 1;

        for (int i = 0; i < n && ok == 1; i++) {
            int res = scanf("%d", &a[i]);
            if (res != 1) {
                ok = 0;
            }
        }

        skip_line(); // убираем лишние символы из буфера ввода

        if (ok == 0) {
            printf("Ошибка: массив содержит нецелое число.\n");
        }
    }
}

// Автоматическое создание случайного массива
void generate_array(int a[], int n) {
    for (int i = 0; i < n; i++) {
        a[i] = rand() % 100;
    }
}

void print_examples(int examples[EXAMPLES_COUNT][EXAMPLES_SIZE]) {
    char *names[EXAMPLES_COUNT] = {
        "простой выбор, лучшая",
        "простой выбор, обычная",
        "простой выбор, худшая",
        "быстрая сортировка, лучшая",
        "быстрая сортировка, обычная",
        "быстрая сортировка, худшая"
    };

    printf("\nГотовые массивы (рассчитаны на сортировку по возрастанию):\n");
    for (int i = 0; i < EXAMPLES_COUNT; i++) {
        printf("%d - ", i + 1);
        for (int j = 0; j < EXAMPLES_SIZE; j++) {
            printf("%d ", examples[i][j]);
        }
        printf("(%s)\n", names[i]);
    }
}



void quickS(int a[], int l, int r, int n, int type, int mode,
            int *comparisons, int *moves, int *step) {

    if (l >= r) { // в подмассиве 0 или 1 элемент - он уже упорядочен
        return;
    }

    // просто й метод для упорядочивания двух элементов
    if (r - l == 1) {
        if (mode == 2) {
            printf("Шаг %d: подмассив a[%d..%d] из двух элементов\n", *step, l, r);
            printf("    Сравниваемые элементы: (%d ? %d)\n", a[l], a[r]);
            (*step)++;
        }
        (*comparisons)++;
        if (before(a[r], a[l], type)) {
            swap(a, l, r);
            (*moves)++;
        }
        if (mode == 2) {
            print_state(a, n, *comparisons, *moves);
        }
        return;
    }

    int q = a[l + (r - l) / 2]; // опорный элемент
    int i = l;
    int j = r;

    if (mode == 2) {
        printf("Шаг %d: подмассив a[%d...%d], опорный элемент q = %d\n", *step, l, r, q);
        printf("    Сравниваемые элементы: ");
        (*step)++;
    }

    while (i <= j) {
        // двигаем левый указатель
        while (1) {
            (*comparisons)++;
            if (mode == 2) {
                printf("(%d ? %d) ", a[i], q);
            }
            if (before(a[i], q, type) == 0) {
                break;
            }
            i++;
        }

        // двигаем правый указатель
        while (1) {
            (*comparisons)++;
            if (mode == 2) {
                printf("(%d ? %d) ", a[j], q);
            }
            if (before(q, a[j], type) == 0) {
                break;
            }
            j--;
        }

        if (i <= j) {
            if (i != j) { // обмен элемента с самим собой не считаем
                swap(a, i, j);
                (*moves)++;
            }
            i++;
            j--;
        }
    }


    if (mode == 2) {
        printf("\n    Подмассив разделён на a[%d..%d] и a[%d..%d]\n", l, j, i, r);
        print_state(a, n, *comparisons, *moves);
    }

    quickS(a, l, j, n, type, mode, comparisons, moves, step);
    quickS(a, i, r, n, type, mode, comparisons, moves, step);
}

void QuickSort(int a[], int n, int type, int mode) {
    printf("\n------------------------------------\n");
    printf("Метод сортировки: Быстрая сортировка\n");
    printf("Исходный массив: ");
    print_array(a, n);
    print_mode(mode);

    int comparisons = 0;
    int moves = 0;
    int step = 1;

    quickS(a, 0, n - 1, n, type, mode, &comparisons, &moves, &step);

    printf("Отсортированный массив: ");
    print_array(a, n);
    printf("Количество сравнений: %d\n", comparisons);
    printf("Количество перемещений: %d\n", moves);
}


void SelectionSort(int a[], int n, int type, int mode) {
    printf("\n----------------------------------------------------\n");
    printf("Метод сортировки: Сортировка посредством простого выбора\n");
    printf("Исходный массив: ");
    print_array(a, n);
    print_mode(mode);

    int comparisons = 0;
    int moves = 0;

    for (int i = 0; i < n - 1; i++) {
        int best = i; // индекс минимального (максимального) элемента

        if (mode == 2) {
            printf("Шаг %d: ставим на место элемент a[%d]\n", i + 1, i);
            printf("    Сравниваемые элементы: ");
        }

        for (int j = i + 1; j < n; j++) {
            comparisons++;
            if (mode == 2) {
                printf("(%d ? %d) ", a[j], a[best]);
            }
            if (before(a[j], a[best], type)) {
                best = j;
            }
        }

        if (mode == 2) {
            printf("\n    Найден %s элемент: %d (позиция %d)\n",
                   type == 1 ? "минимальный" : "максимальный", a[best], best);
        }

        if (best != i) {
            swap(a, i, best);
            moves++;
        }

        if (mode == 2) {
            print_state(a, n, comparisons, moves);
        }
    }

    printf("Отсортированный массив: ");
    print_array(a, n);
    printf("Количество сравнений: %d\n", comparisons);
    printf("Количество перемещений: %d\n", moves);
}


int main() {
    int examples[EXAMPLES_COUNT][EXAMPLES_SIZE] = {
        {1, 2, 3, 4, 5, 6, 7, 8, 9, 10},
        {5, 1, 9, 3, 7, 2, 10, 4, 8, 6},
        {2, 3, 4, 5, 6, 7, 8, 9, 10, 1},
        {1, 2, 4, 3, 5, 7, 6, 8, 10, 9},
        {7, 2, 9, 4, 1, 8, 3, 10, 5, 6},
        {1, 4, 6, 8, 10, 5, 2, 7, 3, 9}
    };

    int a[MAX_SIZE]; // массив для простого выбора
    int b[MAX_SIZE]; // копия для быстрой сортировки
    int n;

    srand(12345);

    int input_way = input_int("Как получить массив?\n"
                              "1 - ввести самостоятельно\n"
                              "2 - выбрать из списка готовых массивов\n"
                              "3 - создать автоматически\n"
                              "Ваш выбор >>> ", 1, 3);

    if (input_way == 1) {
        n = input_int("Введите размер массива для сортировки (от 1 до 100) >>> ", 1, MAX_SIZE);
        input_array(a, n);
    } else if (input_way == 2) {
        n = EXAMPLES_SIZE;
        print_examples(examples);

        int number = input_int("Выберите номер массива (от 1 до 6) >>> ", 1, EXAMPLES_COUNT);
        copy_array(examples[number - 1], a, n);
        printf("Выбранный массив: ");
        print_array(a, n);
    } else {
        n = input_int("Введите размер массива (от 1 до 100) >>> ", 1, MAX_SIZE);
        
        generate_array(a, n);
        printf("Созданный массив: ");
        print_array(a, n);
    }

    int sort_type = input_int("Выберите тип сортировки:\n"
                              "1 - по возрастанию\n"
                              "2 - по убыванию\n"
                              "Ваш выбор >>> ", 1, 2);

    int mode = input_int("Выберите режим работы программы:\n"
                         "1 - обычный\n"
                         "2 - тестовый\n"
                         "Ваш выбор >>> ", 1, 2);

    copy_array(a, b, n);

    SelectionSort(a, n, sort_type, mode);
    QuickSort(b, n, sort_type, mode);

    return 0;
}

```


# Семинар по структурам данных

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef enum mark{
    неут = 2,
    удовл = 3,
    хор = 4,
    отл = 5,
} Mark;

int sid = 0;

typedef struct student{
    char secondName[20];
    char firstName[20];
    char patronymic[20];
    int groupNum;
    Mark mark;
    int id;
} Student;

typedef struct studLict{
    Student **list;
    int len;
} StudList;

StudList list = {NULL, 0};

Student * createStudent(char *secondName, char *firstName, char *patronymic, int groupNum, Mark mark, int id);
Student * scanStudent(int id);
void getChoice(int *choice, int min, int max);
void printStudent(int id);
double findAvMark(int groupNum);

int main(){
    int exit = 0;
    while (!exit){
        printf("------------------\n");
        printf("What u want to do?\n1. Create student\n2. Print all students\n3. Get student by id\n4. Print avarage group mark\n5. Exit\n>>> ");
        int choise;
        getChoice(&choise, 1, 5);

        switch(choise){
            case 1:
                list.list = realloc(list.list, sizeof(Student *) * (list.len + 1));
                list.list[list.len] = scanStudent(list.len);
                printf("Student created with id %d\n", list.len);
                list.len++;
                printStudent(list.len - 1);
                
                break;
            case 2:
                for (int i = 0; i < list.len; i++){
                    printStudent(i);
                    printf("\n");
                }
                printf("Students count: %d\n", list.len);
                break;
            case 3:{
                int sid;
                printf("Enter student's id\n>>> ");
                scanf("%d", &sid);
                printStudent(sid);
                break;
            }
            case 4:
                printf("Enter group number\n>>> ");
                int groupNum;
                scanf("%d", &groupNum);
                double av = findAvMark(groupNum);
                
                printf("Avarage mark in group %d: %.4lf\n", groupNum, av);
                break;
            default:
                exit = 1;
                break;
        }
    }
}

Student * createStudent(char *secondName, char *firstName, char *patronymic, int groupNum, Mark mark, int id){
    Student *s = malloc(sizeof(Student));

    
    strcpy(s->secondName, secondName);
    strcpy(s->firstName, firstName);
    strcpy(s->patronymic, patronymic);
    s->groupNum = groupNum;
    s->mark = mark;
    s->id = id;

    return s;
}

Student * scanStudent(int id){
    printf("Enter student's second name, first name, patronymic (max 20 symbols), group number and mark whith space\n>>> ");
    char secondName[20], firstName[20], patronymic[20];
    int groupNum;
    Mark mark;
    scanf("%s %s %s %d %d", secondName, firstName, patronymic, &groupNum, &mark);
    return createStudent(secondName, firstName, patronymic, groupNum, mark, id);
}

void getChoice(int *choice, int min, int max){
    int c;
    scanf("%d", &c);
    if (c < min || c > max) {
        printf("Error - illegal choice\n");
        getChoice(choice, min, max);

    }
    *choice = c;
}

void printStudent(int id){
    if(id >= list.len || id < 0){
        printf("Error - illegal id\n");
        return;
    }
    Student *s = list.list[id];
    printf("Student's id: %d\n", s->id);
    printf("Student's second name: %s\n", s->secondName);
    printf("Student's first name: %s\n", s->firstName);
    printf("Student's patronymic: %s\n", s->patronymic);
    printf("Student's group number: %d\n", s->groupNum);
    printf("Student's mark: %d\n", s->mark);
}

double findAvMark(int groupNum){
    int sum = 0;
    int count = 0;
    for (int i = 0; i < list.len; i++){
        Student *s = list.list[i];
        if (s->groupNum == groupNum){
            sum += s->mark;
            count++;
        }
    }
    return (double)sum/count;
}

```


# Семинар по спискам

``` c
#include <stdio.h>
#include <stdlib.h>

typedef struct node{
    int data;
    struct node *next;
} Node;


Node * addLast(Node * n, int data);
void printList(Node*head);
void freeList(Node *head);
int lenList(Node * head);
Node * createList(int n);
int isInList(Node * head, int d);
Node * addFirst(Node * head, int data);
Node * addAtPos(Node * head, int data, int pos);
Node * addAfterX(Node * head, int data, int x);
Node * deleteFirst(Node * head);
Node * deleteAtPos(Node * head, int pos);
Node * searchInList(Node * head, int d);

// file
Node * getLastElem(Node * head);
void createSpesialLists(Node * head, Node * l1, Node * l2);



int main(){
    // printf("Введите список: ");
    // Node * head = createList(5);
    // printf("Список: ");
    

    Node * head = addFirst(NULL, 10);
    printList(head);

    Node * d = deleteFirst(head);
    printList(d);

    Node * d2 = deleteFirst(head);
    printList(d2);

    // printf("Длинна: %d\n", lenList(head));

    freeList(head);
}


Node * addLast(Node * n, int data){
    Node *new = malloc(sizeof(Node));
    new->data = data;
    new->next = NULL;
    n->next = new;
    return new;
}

void printList(Node*head){
    Node * cur = head;
    while (cur != NULL){
        printf("%d ", cur->data);
        cur = cur->next;
    }
    printf("\n");
}

void freeList(Node *head){
    Node *cur;
    while (head != NULL){
        cur = head->next;
        free(head);
        head = cur;
    }
    free(cur);
}

int lenList(Node * head){
    Node * cur = head;
    int l = 0;
    while (cur != NULL){
        l++;
        cur = cur->next;
    }
    return l;
}

Node * createList(int n){
    int d;
    Node * head = malloc(sizeof(Node));
    scanf("%d", &d);
    head->data = d;
    head->next = NULL;
    Node * cur = head;
    for (int i = 1; i < n; i++){
        scanf("%d", &d);
        cur = addLast(cur, d);
    }
    return head;
}

int isInList(Node * head, int d){
    Node * cur = head;
    while (cur != NULL){
        if (cur->data == d) return 1;
        cur = cur->next;
    }
    return 0;
}

Node * addFirst(Node * head, int data){
    Node *new = malloc(sizeof(Node));
    new->data = data;
    new->next = head;
    return new;
}

Node * addAtPos(Node * head, int data, int pos){
    Node * new = malloc(sizeof(Node));
    new->data = data;
    Node * cur = head;
    while (pos-- > 0) cur = cur->next;
    new->next = cur->next;
    cur->next = new;
    return head;
}


Node * deleteAtPos(Node * head, int pos){
    Node * cur = head;
    while (pos-- > 0) cur = cur->next;
    cur->next = cur->next->next;
    return head;
}

Node * addAfterX(Node * head, int data, int x){
    Node * new = malloc(sizeof(Node));
    new->data = data;
    Node * cur = head;
    while(cur->data != x) cur = cur->next;
    new->next = cur->next;
    cur->next = new;
    return head;
}


Node * deleteFirst(Node * head){
    if (head == NULL) return NULL;
    Node * cur = head;
    head = head->next;
    free(cur);
    return head;
}

Node * searchInList(Node * head, int d){
    Node * cur = head;
    while (cur != NULL){
        if (cur->data == d) return cur;
        cur = cur->next;
    }
    return NULL;
}




// file

Node * getLastElem(Node * head){
    Node * cur = head;
    while (cur->next != NULL) cur = cur->next;
    return cur;
}

```

# Семинар по стеку

``` c
#include <stdio.h>
#include <stdlib.h>

typedef struct node{
    int data;
    struct node * link;
} Node;

typedef struct stack {
    int lenght;
    Node * top;
} Stack;

void push(Stack * stack, int data);
int isEmpty(Stack * stack);
Node * pop(Stack * stack);
void printStack(Stack * stack, int withSpaces);
Stack * initStack();
void task1();
void task2();

int main(){
    task1();
    task2();
}

void push(Stack * stack, int data){
    Node * new = malloc(sizeof(Node));
    new->data = data;
    new->link = stack->top;
    stack->top = new;
    stack->lenght++;
}

int isEmpty(Stack * stack){
    if (stack->lenght == 0)
        return 1;
    return 0;
}

Node * pop(Stack * stack){
    if(isEmpty(stack))
        return NULL;
    Node *q = stack->top;
    stack->top = q->link;
    free(q);
    stack->lenght--;
    return stack->top;
}

void printStack(Stack * stack, int withSpaces){
    Node * q = stack->top;
    while(q != NULL){
        printf("%d", q->data);
        if (withSpaces)
            printf(" ");
        q = q->link;
    }
    printf("\n");
}

Stack * initStack(){
    Stack * stack = malloc(sizeof(Stack));
    stack->top = NULL;
    stack->lenght = 0;
    return stack;
}

void task1(){
    Stack * stack = initStack();
    // вводим до нуля числа в стек
    printf("Enter numbers (0 to exit) >>> ");
    int n;
    scanf("%d", &n);
    while(n != 0){
        push(stack, n);
        scanf("%d", &n);
    }

    printStack(stack, 1);
}

void task2(){
    Stack * stack = initStack();

    printf("Enter numder in 10th system >>> ");
    int n;
    scanf("%d", &n);
    while(n != 0){
        push(stack, n % 2);
        n /= 2;
    }

    printStack(stack, 0);
}

```

# Семинар по деревьям поиска

``` c
#include <stdio.h>
#include <stdlib.h>

typedef struct treeNode {
    int data;
    struct treeNode * left;
    struct treeNode * right;
} TreeNode;

TreeNode * addNode(TreeNode * root, int data);
TreeNode * createTree(int n);
void printTree(TreeNode * root);
void freeTree(TreeNode * root);
int findMax(TreeNode * root);
int compareTrees(TreeNode * r1, TreeNode * r2);
int sumTree(TreeNode * root);
int treeHeight(TreeNode * root);
int deleteElem(TreeNode * root, int data);
void CreateNTree(TreeNode * root, int n);
TreeNode * copyTree(TreeNode * root, TreeNode * newRoot);
void mergeTrees(TreeNode * newRoot, TreeNode * root1, TreeNode * root2);

int main(){
    int n;
    printf("Enter number of nodes >>> ");
    scanf("%d", &n);
    TreeNode * root = createTree(n);
    printTree(root);
    printf("\n");
    printf("Max: %d\n", findMax(root));
    printf("Sum: %d\n", sumTree(root));

    printf("Enter number of nodes(second tree) >>> ");
    scanf("%d", &n);
    TreeNode * root2 = createTree(n);
    printTree(root2);
    printf("\n");
    printf("Max: %d\n", findMax(root2));

    printf("Trees are %s\n", compareTrees(root, root2) ? "equal" : "not equal");
    freeTree(root);
    freeTree(root2);
}

TreeNode * addNode(TreeNode * root, int data){
    if (root == NULL){
        TreeNode * new = malloc(sizeof(TreeNode));
        new->data = data;
        new->left = NULL;
        new->right = NULL;
        return new;
    }
    if (data < root->data){
        root->left = addNode(root->left, data);
    } else {
        root->right = addNode(root->right, data);
    }
    return root;
}

TreeNode * createTree(int n){
    printf("Enter tree data >>> ");
    TreeNode * root = NULL;
    for (int i = 0; i < n; i++){
        int d;
        scanf("%d", &d);
        root = addNode(root, d);
    }
    return root;
}

void printTree(TreeNode * root){
    if (root == NULL) return;
    printTree(root->left);
    printf("%d ", root->data);
    printTree(root->right);
}

void freeTree(TreeNode * root){
    if (root == NULL) return;
    freeTree(root->left);
    freeTree(root->right);
    free(root);
}

int findMax(TreeNode * root){
    if (root == NULL) return 0;
    if (root->right == NULL)
        return root->data;
    return findMax(root->right);
}

int compareTrees(TreeNode * r1, TreeNode * r2){
    if (r1 == NULL && r2 == NULL) return 1;
    if (r1 == NULL || r2 == NULL) return 0;
    if (r1->data != r2->data) return 0;
    return compareTrees(r1->left, r2->left) && compareTrees(r1->right, r2->right);
}

int sumTree(TreeNode * root){
    if (root == NULL) return 0;
    return root->data + sumTree(root->left) + sumTree(root->right);
}

int treeHeight(TreeNode * root){
    if (root == NULL) return 0;
    int leftHeight = treeHeight(root->left);
    int rightHeight = treeHeight(root->right);
    return (leftHeight > rightHeight ? leftHeight : rightHeight) + 1;
}

int deleteElem(TreeNode * root, int data){
    if (root == NULL) return 0;
    if (data < root->data){
        return deleteElem(root->left, data);
    } else if (data > root->data){
        return deleteElem(root->right, data);
    } else {
        if (root->left == NULL && root->right == NULL){
            free(root);
            return 1;
        } else if (root->left == NULL){
            TreeNode * temp = root;
            root = root->right;
            free(temp);
            return 1;
        } else if (root->right == NULL){
            TreeNode * temp = root;
            root = root->left;
            free(temp);
            return 1;
        } else {
            TreeNode * temp = root->right;
            while (temp->left != NULL){
                temp = temp->left;
            }
            root->data = temp->data;
            return deleteElem(root->right, temp->data);
        }
    }
}

void CreateNTree(TreeNode * root, int n){
    if (n == 0) return;
    root->data = n;
    TreeNode * l = malloc(sizeof(TreeNode));
    CreateNTree(l, n - 1);
    root->left = l;
    TreeNode * r = malloc(sizeof(TreeNode));
    CreateNTree(r, n - 1);
    root->right = r;
}

TreeNode * copyTree(TreeNode * root, TreeNode * newRoot){
    if (root == NULL) return NULL;
    newRoot = malloc(sizeof(TreeNode));
    newRoot->data = root->data;
    newRoot->left = copyTree(root->left, newRoot->left);
    newRoot->right = copyTree(root->right, newRoot->right);
    return newRoot;
}

void mergeTrees(TreeNode * newRoot, TreeNode * root1, TreeNode * root2){
    if (root1 == NULL && root2 == NULL) return;
    if (root1 != NULL){
        newRoot = addNode(newRoot, root1->data);
        mergeTrees(newRoot, root1->left, root1->right);
    }
    if (root2 != NULL){
        newRoot = addNode(newRoot, root2->data);
        mergeTrees(newRoot, root2->left, root2->right);
    }
}

```

# Семинар по файлам

``` c
#include <stdio.h>

void append(const char *f, const char *g, const char *h);
int max_elem(const char *f);
void merge(const char *f, const char *g, const char *h);

int main(void) {
    // 1
    {
        FILE *f = fopen("g.txt", "w");
        fprintf(f, "abc");
        fclose(f);

        f = fopen("h.txt", "w");
        fprintf(f, "DEF");
        fclose(f);

        append("f.txt", "g.txt", "h.txt");

        f = fopen("f.txt", "r");
        printf("append: ");
        char c;
        while ((c = fgetc(f)) != EOF)
            putchar(c);
        printf("\n");
        fclose(f);
    }

    // 2
    {
        FILE *f = fopen("nums.txt", "w");
        fprintf(f, "3\n7\n2\n9\n1\n");
        fclose(f);

        printf("max_elem: %d\n", max_elem("nums.txt"));
    }

    // 3
    {
        FILE *f = fopen("f.txt", "w");
        fprintf(f, "1\n3\n5\n");
        fclose(f);

        f = fopen("g.txt", "w");
        fprintf(f, "2\n4\n6\n");
        fclose(f);

        merge("f.txt", "g.txt", "h.txt");

        f = fopen("h.txt", "r");
        printf("merge: ");
        int x;
        while (fscanf(f, "%d", &x) == 1)
            printf("%d ", x);
        printf("\n");
        fclose(f);
    }

    return 0;
}

// 1
void append(const char *f, const char *g, const char *h) {
    FILE *ff, *fg, *fh;
    char c;

    ff = fopen(f, "w");
    if (ff == NULL)
        return;

    fg = fopen(g, "r");
    if (fg != NULL) {
        while ((c = fgetc(fg)) != EOF)
            fputc(c, ff);
        fclose(fg);
    }

    fh = fopen(h, "r");
    if (fh != NULL) {
        while ((c = fgetc(fh)) != EOF)
            fputc(c, ff);
        fclose(fh);
    }

    fclose(ff);
}

// 2
int max_elem(const char *f) {
    FILE *fi;
    int x, max;
    int first = 1;

    fi = fopen(f, "r");
    if (fi == NULL)
        return 0;

    while (fscanf(fi, "%d", &x) == 1) {
        if (first || x > max) {
            max = x;
            first = 0;
        }
    }

    fclose(fi);
    return max;
}

// 3
void merge(const char *f, const char *g, const char *h) {
    FILE *ff, *gg, *hh;
    int a, b;
    int ea, eb;

    ff = fopen(f, "r");
    gg = fopen(g, "r");
    hh = fopen(h, "w");

    if (ff == NULL || gg == NULL || hh == NULL) {
        if (ff) fclose(ff);
        if (gg) fclose(gg);
        if (hh) fclose(hh);
        return;
    }

    ea = fscanf(ff, "%d", &a) == 1;
    eb = fscanf(gg, "%d", &b) == 1;

    while (ea && eb) {
        if (a <= b) {
            fprintf(hh, "%d\n", a);
            ea = fscanf(ff, "%d", &a) == 1;
        } else {
            fprintf(hh, "%d\n", b);
            eb = fscanf(gg, "%d", &b) == 1;
        }
    }

    while (ea) {
        fprintf(hh, "%d\n", a);
        ea = fscanf(ff, "%d", &a) == 1;
    }

    while (eb) {
        fprintf(hh, "%d\n", b);
        eb = fscanf(gg, "%d", &b) == 1;
    }

    fclose(ff);
    fclose(gg);
    fclose(hh);
}

```