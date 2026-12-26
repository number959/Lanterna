cmake_minimum_required(VERSION 3.22)
set(EXTRA_COMPONENT_DIRS nucleo)
if(NOT DEFINED PROJECT_VER)
  set(PROJECT_VER prova) # la versione vera la passa scripts/build-waveshare.sh
endif()
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
idf_build_set_property(MINIMAL_BUILD ON)
project(polaris-waveshare)
