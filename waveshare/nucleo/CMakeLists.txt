idf_component_register(SRC_DIRS . EXCLUDE_SRCS finta.c INCLUDE_DIRS .) # l'aria finta serve solo alle prove
target_compile_options(${COMPONENT_LIB} PRIVATE -O2)
# Le funzioni che girano per ogni punto stanno in SRAM: dalla flash aspetterebbero la cache, che serve già ai caratteri e alla radio
set_source_files_properties(tela.c PROPERTIES COMPILE_OPTIONS "-include;esp_attr.h;-DVELOCE=IRAM_ATTR")
