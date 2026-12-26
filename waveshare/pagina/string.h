#pragma once
#include <stddef.h>
// Nel browser non c'è la libreria del C: le poche funzioni che servono al nucleo stanno in ponte.c.
void *memcpy(void *dove, const void *da, size_t n);
void *memmove(void *dove, const void *da, size_t n);
void *memset(void *dove, int v, size_t n);
int memcmp(const void *a, const void *b, size_t n);
size_t strlen(const char *s);
size_t strnlen(const char *s, size_t max);
int strcmp(const char *a, const char *b);
char *strncpy(char *dove, const char *da, size_t n);
