idf_component_register(SRC_DIRS . EXCLUDE_SRCS finta.c INCLUDE_DIRS .) # l'aria finta serve solo alle prove
target_compile_options(${COMPONENT_LIB} PRIVATE -O2)
